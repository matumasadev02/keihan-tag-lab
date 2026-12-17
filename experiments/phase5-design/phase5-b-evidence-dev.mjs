// Actual development evidence only. No reserved execution path or unlock flag.
import {createHash,randomUUID} from 'node:crypto';
import {mkdirSync,existsSync,readFileSync,readdirSync,openSync,writeFileSync,fsyncSync,closeSync,renameSync,unlinkSync,rmdirSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {performance} from 'node:perf_hooks';
import {isDeepStrictEqual as same} from 'node:util';
import {createBoardMatch} from '../../engine/phase4-baseline/board-match.mjs';
import {planGroups,settingsForCondition,protocolHash} from './phase5-b-pilot.mjs';
import {origin,checkOrigin,metricsFromRow} from './phase5-b-batch.mjs';
import {countPredictionAudit} from './belief-prediction-audit.mjs';

export const schema='phase5-b-development-evidence-v1';
const plan=planGroups(),byId=new Map(plan.map(g=>[g.id,g]));
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const sha=b=>createHash('sha256').update(b).digest('hex');
function planned(id){
 const g=byId.get(id);if(!g)throw Error('unknown development group; final locked');return g;
}
export function summarizeMatch(g,condition,match,elapsedMs,maxRssKiB){
 const r=match.result;
 if(!same(match.scenario.researchControls,g.controls)||match.scenario.seed!==g.seed||
    match.scenario.teamCount!==g.teamCount||match.scenario.encounter!=='verified'||
    match.manifest.stationCount!==59||match.manifest.clock.T!==1800||
    match.manifest.researchLoop.catalogueMode!==condition.catalogueMode||
    match.manifest.researchLoop.hunterMode!==condition.hunterMode||
    match.manifest.researchLoop.predictionAuditMode!==true)throw Error('match identity mismatch');
 const normal=r.kind==='normal'&&!r.timeline.some(e=>e.kind==='settlement'&&e.status==='exception');
 const innings=r.innings.map((i,j)=>{
   const b=r.boardInnings[j];
   if(!b||b.inning!==i.inning)throw Error('inning alignment');
   const issued=i.main.filter(m=>m.start<i.terminal).length,achieved=i.main.filter(m=>m.result?.status==='achieved').length;
   if(achieved>issued||issued&&!b.researchProposalTrace?.proposal)throw Error('mission evidence mismatch');
   return {inning:i.inning,runner:i.runner,hunters:i.hunters??[i.hunter],L:i.L,T:i.T,reason:i.reason,
     issued,achieved,proposalStatus:b.researchProposalTrace?.internalStatus??'not-reached',score:i.score,
     ...(g.teamCount===3?{allocation:i.allocation}:{})};
 });
 let allowedRunnerChoices=0;
 for(const i of r.boardInnings)for(const a of i.runnerAvoidanceActions??[]){
   if(!a.allowedIds.includes(a.actionId))throw Error('illegal runner choice');
   allowedRunnerChoices++;
 }
 const prediction=condition.hunterMode==='belief'?countPredictionAudit(r):null;
 if(condition.hunterMode==='baseline'&&r.boardInnings.some(i=>i.researchActions.some(a=>a.predictionAudit)))throw Error('baseline prediction audit');
 const row={condition,normal,kind:r.kind,reason:r.reason,innings,elapsedMs,maxRssKiB,metrics:null,
   ...(g.teamCount===3?{scoreUnitDenominator:r.scoreUnitDenominator,hunterTotals:r.hunterTotals}:{})};
 row.metrics=metricsFromRow(row,g);
 return {...row,prediction,allowedRunnerChoices,manifestHash:hash(match.manifest),matchHash:hash(match)};
}
export function executeDevelopment(id,o=origin()){
 const g=planned(id);checkOrigin(o);
 const cases=g.conditions.map(condition=>{
   const settings=settingsForCondition(g,condition);
   settings.researchLoop.predictionAuditMode=true;
   const begin=performance.now();
   const match=createBoardMatch(settings)({teamCount:g.teamCount,seed:g.seed,encounter:'verified',researchControls:g.controls});
   const summary=summarizeMatch(g,condition,match,performance.now()-begin,process.resourceUsage().maxRSS);
   return {condition,summary,match};
 });
 return {schema,finalLocked:true,authorization:false,synthetic:false,origin:o,group:g,cases};
}
export function validateRecord(record,id,o){
 const g=planned(id);checkOrigin(o);
 if(record?.schema!==schema||record.finalLocked!==true||record.authorization!==false||record.synthetic!==false||
    !same(record.origin,o)||!same(record.group,g)||!Array.isArray(record.cases)||record.cases.length!==4)throw Error('evidence record identity');
 for(const [j,c] of record.cases.entries()){
   if(!same(c.condition,g.conditions[j]))throw Error('condition mismatch');
   const {elapsedMs,maxRssKiB}=c.summary;
   if(!same(c.summary,summarizeMatch(g,c.condition,c.match,elapsedMs,maxRssKiB)))throw Error('evidence summary mismatch');
   if(j&& !same(c.match.manifest.sourceHashes,record.cases[0].match.manifest.sourceHashes))throw Error('board hash mismatch');
 }
 return record;
}
const fileFor=(out,id)=>join(out,id+'.json');
function read(out,id,o){
 const bytes=readFileSync(fileFor(out,id)),record=validateRecord(JSON.parse(bytes),id,o);
 return {record,sha256:sha(bytes),bytes:bytes.length};
}
export function saveDevelopment(out,id){
 planned(id);const o=origin();mkdirSync(out,{recursive:true});
 const marker=join(out,'DEVELOPMENT-EVIDENCE.marker');
 if(!existsSync(marker)){
   if(readdirSync(out).length)throw Error('refuse nonempty unrelated directory');
   writeFileSync(marker,JSON.stringify({schema,origin:o})+'\n',{flag:'wx'});
 }
 if(!same(JSON.parse(readFileSync(marker,'utf8')),{schema,origin:o}))throw Error('evidence directory origin mismatch');
 const file=fileFor(out,id);if(existsSync(file))return read(out,id,o);
 const lock=file+'.lock';mkdirSync(lock);let tmp=null;
 try{
   if(existsSync(file))return read(out,id,o);
   const record=validateRecord(executeDevelopment(id,o),id,o);
   const bytes=Buffer.from(JSON.stringify(record)+'\n');
   tmp=file+'.'+randomUUID()+'.tmp';
   const fd=openSync(tmp,'wx');try{writeFileSync(fd,bytes);fsyncSync(fd);}finally{closeSync(fd);}
   if(existsSync(file))throw Error('unexpected concurrent result');
   renameSync(tmp,file);tmp=null;
   const restored=read(out,id,o);if(restored.sha256!==sha(bytes))throw Error('evidence readback mismatch');
   return restored;
 }finally{if(tmp!==null&&existsSync(tmp))unlinkSync(tmp);rmdirSync(lock);}
}
export function collectDevelopment(out){
 const o=JSON.parse(readFileSync(join(out,'DEVELOPMENT-EVIDENCE.marker'),'utf8'));
 if(o.schema!==schema)throw Error('evidence marker');checkOrigin(o.origin);
 const allowed=new Set(['DEVELOPMENT-EVIDENCE.marker',...plan.map(g=>g.id+'.json')]);
 for(const f of readdirSync(out))if(!allowed.has(f))throw Error('unexpected or unfinished file '+f);
 const entries=plan.filter(g=>existsSync(fileFor(out,g.id))).map(g=>read(out,g.id,o.origin));
 const present=new Set(entries.map(e=>e.record.group.id));
 return {schema,finalLocked:true,authorization:false,protocolHash,origin:o.origin,expectedGroups:64,
   missing:plan.filter(g=>!present.has(g.id)).map(g=>g.id),
   entries:entries.map(e=>({id:e.record.group.id,sha256:e.sha256,bytes:e.bytes,summaries:e.record.cases.map(c=>c.summary)})),
   limitations:['development only; full engine output is not independent proof of every legal action, safety, or secrecy']};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const [cmd,out,id,...extra]=process.argv.slice(2);if(extra.length)throw Error('unexpected arguments');
 if(cmd==='run'&&out&&id){const e=saveDevelopment(out,id);console.log(JSON.stringify({id,sha256:e.sha256,bytes:e.bytes}));}
 else if(cmd==='collect'&&out&&!id)console.log(JSON.stringify(collectDevelopment(out)));
 else throw Error('development only: run DIR DEVELOPMENT_GROUP | collect DIR');
}
