// Private, development-only decision witnesses. No final engine path or unlock option.
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {closeSync,fsyncSync,linkSync,lstatSync,openSync,readFileSync,realpathSync,
  unlinkSync,writeFileSync} from 'node:fs';
import {join,sep} from 'node:path';
import {pathToFileURL} from 'node:url';
import {gzipSync,gunzipSync} from 'node:zlib';
import {isDeepStrictEqual as same} from 'node:util';
import {createBoardMatch} from '../../engine/phase4-baseline/board-match.mjs';
import {planGroups,settingsForCondition} from './phase5-b-pilot.mjs';
import {auditSource} from './h4-evidence-replay.mjs';
import {checkBoundaries} from './h4-boundaries.mjs';
import {validateRecord} from './phase5-b-evidence-dev.mjs';

const receiptHash='bae0a4d3f17195e090acc584ced5ab33f1b610adffca9a856a8871f7016f2064';
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const schema='phase5-private-decisions-dev-v1';
const lock={authorization:false,finalLocked:true,decision:'hold'};

export function privateRoot(dir,repo){
  const path=realpathSync(dir),stat=lstatSync(dir);
  assert(stat.isDirectory()&&stat.uid===process.getuid()&&!(stat.mode&0o077));
  assert(path!==repo&&!path.startsWith(repo+sep));
  return path;
}

export function publish(file,bytes){
  const tmp=file+'.'+randomUUID()+'.tmp';
  const fd=openSync(tmp,'wx',0o600);
  try{
    try{writeFileSync(fd,bytes);fsyncSync(fd);}finally{closeSync(fd);}
    linkSync(tmp,file); // Fail on conflict, including concurrent publication.
  }finally{unlinkSync(tmp);}
}

function readPrivate(file){
  const st=lstatSync(file);
  assert(st.isFile()&&st.uid===process.getuid()&&!(st.mode&0o077)&&st.nlink===1);
  return readFileSync(file);
}

// Keep the exact per-call inputs validated by checkBoundaries. Shared histories,
// reports and published frames are already present in the hash-bound match.
export function selectWitness(t){
  const {inning,cap,safetyTick,terminalEvent,generatedMissionRows,generatedNotices}=t;
  const decisions=t.decisions.map(d=>{
    const {at,team,input,context,objective,rngBefore,rngAfter,legalIds,allowedIds,
      actionId,regionPrefix,hunterPrefix,runnerHistory,beliefAudit}=d;
    if(objective!==null){
      const {sampleAt,stationId,stationIds}=objective;
      assert(Number.isSafeInteger(sampleAt));
      if(stationIds!==undefined){
        assert(Array.isArray(stationIds)&&stationIds.length>1&&stationIds.every(s=>typeof s==='string'));
        assert.deepEqual(objective,{kind:'research-station-choice',stationIds,sampleAt});
      }else{
        assert.equal(typeof stationId,'string');
        assert.deepEqual(objective,{kind:'fixed-station-visit',stationId,sampleAt});
      }
    }
    return {at,team,input,context,objective,rngBefore,rngAfter,legalIds,allowedIds,
      actionId,regionPrefix,hunterPrefix,...(runnerHistory?{runnerHistory}:{}),
      ...(beliefAudit?{beliefAudit}:{})};
  });
  return {inning,cap,safetyTick,terminalEvent,generatedMissionRows,generatedNotices,decisions,
    ...(Object.hasOwn(t,'regionProofs')?{regionProofs:t.regionProofs}:{})};
}

function capture(group,record){
  return record.cases.map(({condition,summary,match})=>{
    const settings=settingsForCondition(group,condition);
    settings.researchLoop.predictionAuditMode=true;
    const traced=createBoardMatch(settings)({teamCount:group.teamCount,seed:group.seed,
      researchControls:group.controls,encounter:'verified',h4Trace:true});
    const {h4Trace,...plain}=traced;
    assert(same(JSON.parse(JSON.stringify(plain)),match),'match parity');
    const {boundaryChecks}=checkBoundaries(group.id,condition,traced);
    return {condition,matchHash:summary.matchHash,innings:h4Trace.map(selectWitness),boundaryChecks};
  });
}

export function verifyCase(id,source,saved){
  const {match,condition,summary}=source;
  assert.deepEqual(saved.condition,condition);
  assert.equal(saved.matchHash,summary.matchHash);
  const h4Trace=saved.innings.map((w,j)=>{
    const {start,runner,records,regionNotices,hunterNotices,mainNotices}=match.result.boardInnings[j];
    assert.deepEqual(w,selectWitness(w));
    return {...w,start,runner,records,regionNotices,hunterNotices,mainNotices};
  });
  const {boundaryChecks}=checkBoundaries(id,condition,{...match,h4Trace});
  assert.deepEqual(saved,{condition,matchHash:summary.matchHash,innings:saved.innings,boundaryChecks});
}

function run(command,base,dir,id){
  const group=planGroups().find(g=>g.id===id);
  assert(group&&['save','check'].includes(command));
  const origin=auditSource();
  const repo=execFileSync('git',['rev-parse','--show-toplevel'],{encoding:'utf8'}).trimEnd();
  const root=privateRoot(dir,realpathSync(repo));
  assert(![realpathSync(base),realpathSync(join(base,'records'))].includes(root));
  const receipt=readFileSync(join(base,'receipt.json'));
  assert.equal(sha(receipt),receiptHash);
  const {rawHashes,origin:source}=JSON.parse(receipt);
  const bytes=readFileSync(join(base,'records',id+'.json'));
  assert.equal(sha(bytes),rawHashes[id]);
  const record=validateRecord(JSON.parse(bytes),id,source);
  const meta={schema,...lock,origin,source,id,receiptHash,rawHash:sha(bytes)};
  const file=join(root,id+'.json.gz');
  const fresh=command==='save'&&!lstatSync(file,{throwIfNoEntry:false});
  let original;
  if(fresh){
    original=gzipSync(JSON.stringify({...meta,cases:capture(group,record)}));
    publish(file,original);
  }
  const compressed=readPrivate(file);
  if(fresh)assert(compressed.equals(original));
  const {cases,...header}=JSON.parse(gunzipSync(compressed,{maxOutputLength:128*1024*1024}));
  assert.deepEqual(header,meta);
  assert.equal(cases.length,4);
  if(!fresh)cases.forEach((c,j)=>verifyCase(id,record.cases[j],c));
  return {...meta,sha256:sha(compressed),bytes:compressed.length,
    elapsedMs:performance.now(),maxRssKiB:process.resourceUsage().maxRSS};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{
    assert.equal(process.argv.length,6);
    console.log(JSON.stringify(run(...process.argv.slice(2))));
  }catch{
    console.error('Private development evidence failed. Do not use partial results.');
    process.exitCode=1;
  }
}
