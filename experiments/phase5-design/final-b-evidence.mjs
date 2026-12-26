// Development CLI. The immutable comparison contract never grants execution.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {createBoardMatch} from '../../engine/phase4-baseline/board-match.mjs';
import {planGroups,settingsForCondition} from './phase5-b-pilot.mjs';
import {finalComparisonContract} from './phase5-final-b-contract.mjs';
import {summarizeMatch} from './phase5-b-evidence-dev.mjs';
import {auditSource} from './h4-evidence-replay.mjs';
import {checkBoundaries} from './h4-boundaries.mjs';
import {selectWitness} from './h5-private-evidence.mjs';

const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const settingsFor=(g,c)=>{
  const s=settingsForCondition(g,c);
  s.researchLoop.predictionAuditMode=true;
  return s;
};

export function integratedContract(){
  const base=finalComparisonContract();
  assert.equal(base.contractHash,'72b5ffa8bad40f539fc6f8084b3a79af4e947031b3c793d535a46d54e9942282');
  const settings=[];
  for(const g of planGroups().filter(g=>g.seed===100054)){
    for(const condition of g.conditions){
      settings.push({profile:g.profile,teams:g.teamCount,condition,settingsHash:hash(settingsFor(g,condition))});
    }
  }
  assert.equal(hash(settings),'a2f9aa2ffbc34d62cc365eb98ff837ed0d11e3c99930ccfdcce4eac17ce45593');
  const contract={schema:'phase5-final-b-clock-v1',baseHash:base.contractHash,
    protocolHash:base.protocolHash,settings,scenario:{regionContinuity:true,encounter:'verified'},
    issuer:'synthetic-clock',through:'current-slot-including-local-reports',receipt:'same-tick',
    noConfirmation:'fixed-slot-null-region-and-observedAt',stopFirst:true,productionDelivery:false,
    predictionAuditMode:true,decision:'hold',finalLocked:true,authorization:false};
  return {...contract,contractHash:hash(contract)};
}

function scenario(group,mode){
  return {teamCount:group.teamCount,seed:group.seed,researchControls:group.controls,
    encounter:'verified',regionContinuity:true,safetyAt:mode==='safety'?0:null};
}

export function capture(mode,id,binding){
  // No flag, environment variable or supplied record can grant execution.
  assert(['development','safety'].includes(mode),'final locked');
  const group=planGroups().find(g=>g.id===id);
  assert(group&&group.split==='development','development only');
  return recordGroup(group,mode,binding);
}

// The engine also checks the worker entry point for every reserved seed.
export function recordGroup(group,mode,binding){
  assert.deepEqual(group,planGroups(mode==='final'?'reserved':'development').find(g=>g.id===group.id));
  const origin=auditSource();
  const cases=group.conditions.map(condition=>{
    const settings=settingsFor(group,condition);
    const settingsHash=hash(settings);
    const run=createBoardMatch(settings);
    const start=performance.now();
    const {h4Trace,...match}=run({...scenario(group,mode),h4Trace:true});
    // Preserve abnormal matches too. Calculate no metrics until offline verification.
    return {condition,settingsHash,elapsedMs:performance.now()-start,
      maxRssKiB:process.resourceUsage().maxRSS,match,innings:h4Trace.map(selectWitness)};
  });
  assert.deepEqual(auditSource(),origin);
  return {mode,binding,origin,group,cases};
}

export function checkSettings(manifest,settings){
  for(const name of ['researchLoop','regionConfig','starts','facilities','clock','policyByRole','Q','K']){
    assert.deepEqual(manifest[name],settings[name],name);
  }
  assert.deepEqual(manifest.sourceHashes,settings.board.sourceHashes);
  assert.deepEqual(manifest.schedule,settings.board.manifest);
  assert.deepEqual(manifest.buffers,settings.board.input.buffers);
  assert.deepEqual(manifest.competitionStations,settings.board.competitionStations);
  assert.equal(manifest.captureDelay,1);
  assert.equal(manifest.stationCount,59);
}

export function inspectRecord(packet,mode,id,binding,source){
  assert(['development','safety','final'].includes(mode));
  const split=mode==='final'?'reserved':'development';
  const group=planGroups(split).find(g=>g.id===id);
  assert(group);
  const {cases}=packet;
  const origin=auditSource();
  if(source!==undefined){
    assert(/^[0-9a-f]{40}$/.test(source));
    origin.commit=source;
  }
  assert.deepEqual(packet,{mode,binding,origin,group,cases});
  assert(Array.isArray(cases)&&cases.length===4);
  return cases.map((c,i)=>{
    const {condition,match,innings,settingsHash,elapsedMs,maxRssKiB}=c;
    assert.deepEqual(c,{condition,match,innings,settingsHash,elapsedMs,maxRssKiB});
    assert.deepEqual(condition,group.conditions[i]);
    const settings=settingsFor(group,condition);
    assert.equal(settingsHash,hash(settings));
    checkSettings(match.manifest,settings);
    assert.deepEqual(match.scenario,{...scenario(group,mode),readiness:Array(group.teamCount).fill(true),
      visitVerified:true});
    assert(Number.isFinite(elapsedMs)&&elapsedMs>=0&&Number.isSafeInteger(maxRssKiB)&&maxRssKiB>0);
    const r=match.result;
    const normal=r.kind==='normal'&&!r.timeline.some(e=>e.kind==='settlement'&&e.status==='exception');
    if(!normal){
      assert(Array.isArray(innings)&&innings.length===r.boardInnings.length);
      return {normal:false,matchHash:hash(match),metrics:null,kind:r.kind,reason:r.reason};
    }
    const summary=summarizeMatch(group,condition,match,elapsedMs,maxRssKiB);
    const h4Trace=innings.map((w,j)=>{
      assert.deepEqual(w,selectWitness(w));
      const {start,runner,records,regionNotices,hunterNotices,mainNotices}=r.boardInnings[j];
      return {...w,start,runner,records,regionNotices,hunterNotices,mainNotices};
    });
    const {boundaryChecks}=checkBoundaries(id,condition,{...match,h4Trace},split);
    return {normal:true,summary,boundaryChecks};
  });
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{
    const [cmd,mode,id,binding,...extra]=process.argv.slice(2);
    let result;
    if(cmd==='contract'){
      assert.equal(process.argv.length,3);
      result={origin:auditSource(),contract:integratedContract()};
    }else{
      assert((!extra.length||cmd==='verify'&&extra.length===1)&&typeof binding==='string'&&/^[a-f0-9]{64}$/.test(binding));
      if(cmd==='capture')result=capture(mode,id,binding);
      else{
        assert.equal(cmd,'verify');
        const raw=readFileSync(0,'utf8'),packet=JSON.parse(raw);
        assert.equal(JSON.stringify(packet),raw);
        result=inspectRecord(packet,mode,id,binding,extra[0]);
      }
    }
    process.stdout.write(JSON.stringify(result));
  }catch{
    console.error('B evidence rejected. Preserve private files and hold.');
    process.exitCode=1;
  }
}
