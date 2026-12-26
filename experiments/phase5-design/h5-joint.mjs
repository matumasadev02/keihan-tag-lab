// Development only. Every match and its witnesses come from one engine call.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {closeSync,fsyncSync,lstatSync,mkdirSync,openSync,readFileSync,readdirSync,
  realpathSync,rmdirSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {gzipSync,gunzipSync} from 'node:zlib';
import {createBoardMatch} from '../../engine/phase4-baseline/board-match.mjs';
import {planGroups,settingsForCondition} from './phase5-b-pilot.mjs';
import {schema,summarizeMatch,validateRecord} from './phase5-b-evidence-dev.mjs';
import {auditSource} from './h4-evidence-replay.mjs';
import {checkBoundaries} from './h4-boundaries.mjs';
import {privateRoot,publish,selectWitness,verifyCase} from './h5-private-evidence.mjs';
import {fromIndex} from './development-statistics-bridge.mjs';

const groups=planGroups();
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const metadata=(origin,confirmed)=>({schema:confirmed?'phase5-confirmed-dev-v1':'phase5-joint-dev-v1',finalLocked:true,authorization:false,
  decision:'hold',synthetic:false,origin});
const filename=id=>id+'.json.gz';
function planned(id){
  const group=groups.find(g=>g.id===id);
  assert(group,'development only');
  return group;
}

function generate(group,origin,confirmed){
  const cases=[],proofs=[];
  for(const condition of group.conditions){
    const settings=settingsForCondition(group,condition);
    settings.researchLoop.predictionAuditMode=true;
    const begin=performance.now();
    const traced=createBoardMatch(settings)({teamCount:group.teamCount,seed:group.seed,
      researchControls:group.controls,encounter:'verified',h4Trace:true,regionContinuity:confirmed});
    const {h4Trace,...match}=traced;
    const summary=summarizeMatch(group,condition,match,performance.now()-begin,process.resourceUsage().maxRSS);
    assert(summary.normal,'abnormal development match');
    const {boundaryChecks}=checkBoundaries(group.id,condition,traced);
    cases.push({condition,summary,match});
    proofs.push({condition,matchHash:summary.matchHash,innings:h4Trace.map(selectWitness),boundaryChecks});
  }
  const record={schema,finalLocked:true,authorization:false,synthetic:false,origin,group,cases};
  return gzipSync(JSON.stringify({...metadata(origin,confirmed),record,proofs}));
}

function readPrivate(path){
  const st=lstatSync(path);
  assert(st.isFile()&&st.uid===process.getuid()&&!(st.mode&0o077)&&st.nlink===1);
  return readFileSync(path);
}

function syncDir(root){
  const fd=openSync(root,'r');
  try{fsyncSync(fd);}finally{closeSync(fd);}
}

export function verifyBytes(bytes,id,origin,expected,confirmed=false){
  planned(id);
  assert.equal(sha(bytes),expected);
  const plain=gunzipSync(bytes,{maxOutputLength:128*1024*1024});
  const joint=JSON.parse(plain);
  assert(plain.equals(Buffer.from(JSON.stringify(joint))));
  const {record,proofs,...header}=joint;
  assert.deepEqual(header,metadata(origin,confirmed));
  validateRecord(record,id,origin);
  const {group,cases}=record;
  assert.deepEqual(record,{schema,finalLocked:true,authorization:false,synthetic:false,origin,group,cases});
  assert(Array.isArray(proofs)&&proofs.length===cases.length);
  for(const [i,c] of cases.entries()){
    const {condition,summary,match}=c;
    assert.deepEqual(c,{condition,summary,match});
    assert(summary.normal);
    if(confirmed)assert.equal(match.scenario.regionContinuity,true);
    else assert(!Object.hasOwn(match.scenario,'regionContinuity'));
    verifyCase(id,c,proofs[i]);
  }
  return {id,summaries:cases.map(c=>c.summary)};
}

export function checkIndex(root,index,digest){
  assert.equal(sha(index),digest);
  const rows=index.toString().trimEnd().split('\n').map(line=>JSON.parse(line));
  assert.equal(rows.length,groups.length);
  assert.deepEqual(readdirSync(root).sort(),['origin.json',...groups.map(g=>filename(g.id))].sort());
  const seen=new Set();
  for(const [i,{id,sha256,bytes}] of rows.entries()){
    assert.equal(id,groups[i].id);
    assert(/^[0-9a-f]{64}$/.test(sha256)&&!seen.has(sha256));
    seen.add(sha256);
    assert(Number.isSafeInteger(bytes)&&bytes>0);
    assert.deepEqual(rows[i],{id,sha256,bytes});
  }
  return rows;
}

function run(command,dir,...args){
  const confirmed=args.at(-1)==='--continuity';
  if(confirmed)args.pop();
  const auditor=auditSource();
  const repo=execFileSync('git',['rev-parse','--show-toplevel'],{encoding:'utf8'}).trimEnd();
  const root=privateRoot(dir,realpathSync(repo));
  const marker=join(root,'origin.json');
  if(command==='init'){
    assert.equal(args.length,0);
    assert.deepEqual(readdirSync(root),[]);
    publish(marker,JSON.stringify(metadata(auditor,confirmed)));
    syncDir(root);
    return metadata(auditor,confirmed);
  }
  const origin={...auditor};
  if(command==='collect'){
    assert.equal(args.length,3);
    assert(/^[0-9a-f]{40}$/.test(args[2]));
    origin.commit=args[2];
  }
  assert.deepEqual(JSON.parse(readPrivate(marker)),metadata(origin,confirmed));
  if(command==='collect'){
    const [index,digest]=args;
    const rows=checkIndex(root,readPrivate(index),digest);
    const entries=rows.map(({id,sha256,bytes})=>{
      const data=readPrivate(join(root,filename(id)));
      assert.equal(data.length,bytes);
      return verifyBytes(data,id,origin,sha256,confirmed);
    });
    return {...metadata(origin,confirmed),auditor,indexHash:digest,stats:fromIndex({origin,entries,missing:[]})};
  }
  const [id,expected]=args;
  const group=planned(id);
  const file=join(root,filename(id));
  const lock=file+'.lock';
  const fresh=command==='save';
  if(fresh){
    assert.equal(args.length,1);
    // Keep the claim after interruption or failure. Never reroll a failed group.
    mkdirSync(lock,{mode:0o700});
    if(lstatSync(file,{throwIfNoEntry:false})){
      rmdirSync(lock);
      throw Error('already saved');
    }
    syncDir(root);
    const bytes=generate(group,origin,confirmed);
    assert.deepEqual(auditSource(),origin);
    publish(file,bytes);
    syncDir(root);
    assert(readPrivate(file).equals(bytes));
    rmdirSync(lock);
    syncDir(root);
    return {id,sha256:sha(bytes),bytes:bytes.length};
  }
  assert(command==='resume'&&args.length===2);
  assert(!lstatSync(lock,{throwIfNoEntry:false}));
  const bytes=readPrivate(file);
  verifyBytes(bytes,id,origin,expected,confirmed);
  return {id,sha256:expected,bytes:bytes.length};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{console.log(JSON.stringify(run(...process.argv.slice(2))));}
  catch{
    console.error('Joint development evidence failed. Hold the run and preserve the directory.');
    process.exitCode=1;
  }
}
