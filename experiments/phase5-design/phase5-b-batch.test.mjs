import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,writeFileSync,mkdirSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {plan,run,collect,check,metricsFromRow,groupSchema} from './phase5-b-batch.mjs';
import {protocolHash,planGroups,runGroup} from './phase5-b-pilot.mjs';
import {analyze} from './phase5-b-statistics.mjs';

const origin={commit:'a'.repeat(40),protocolHash,node:'v22.14.0',platform:'linux',arch:'x64'};
const getOrigin=()=>origin;
function fixture(g){
 const teams=['A','B','C'].slice(0,g.teamCount);
 return g.conditions.map((condition,k)=>{
   const innings=teams.map((runner,j)=>{
     const hunters=teams.filter(t=>t!==runner),capture=k%2===1&&j===0,L=capture?900:1800;
     const issued=+(k>=2);
     return {inning:'i'+(j+1),runner,hunters,L,T:1800,reason:capture?'capture':'cap',issued,achieved:issued,
       proposalStatus:issued?'proposed':'no-verified-candidate',score:g.teamCount===2?{hunter:capture?'1/2':'0/1'}:null,
       ...(g.teamCount===3?{allocation:Object.fromEntries(teams.map(t=>[t,String(capture&&t===hunters[0]?28800:0)]))}:{})};
   });
   const row={condition,normal:true,kind:'normal',innings,elapsedMs:1,maxRssKiB:1,
     ...(g.teamCount===3?{scoreUnitDenominator:3600,hunterTotals:Object.fromEntries(teams.map(t=>[t,String(innings.reduce((n,i)=>n+Number(i.allocation[t]),0))]))}:{})};
   row.metrics=metricsFromRow(row,g);
   return row;
 });
}
const dir=mkdtempSync(join(tmpdir(),'phase5-b-batch-'));
try{
 const g=plan[0],file=join(dir,g.id+'.json');
 let calls=0;
 const opts={getOrigin,execute:g=>{calls++;return fixture(g);}};
 assert.equal(collect(dir,opts).missing.length,64);
 assert.equal(analyze(collect(dir,opts)).eligibleForExploratoryIntervals,false);
 const record=run(dir,g.id,opts),before=readFileSync(file);
 assert.equal(record.schema,groupSchema);
 assert.deepEqual(run(dir,g.id,opts),record);
 assert.equal(calls,1);assert.deepEqual(readFileSync(file),before);
 assert.throws(()=>run(dir,planGroups('reserved')[0].id,opts),/final locked/);
 assert.throws(()=>run(dir,g.id,{...opts,getOrigin:()=>({...origin,commit:'b'.repeat(40)})}),/record mismatch/);
 const corrupt=structuredClone(record);corrupt.rows[0].metrics.survival=.1;
 assert.throws(()=>check(corrupt,g,origin),/stored metric mismatch/);
 mkdirSync(join(dir,'.stale.lock'));
 assert.throws(()=>collect(dir,opts),/unfinished group/);
 rmSync(join(dir,'.stale.lock'),{recursive:true});
 writeFileSync(join(dir,'unknown.json'),'{}');
 assert.throws(()=>collect(dir,opts),/unexpected group/);
 rmSync(join(dir,'unknown.json'));
 for(const p of plan)run(dir,p.id,opts);
 const report=collect(dir,opts),stats=analyze(report);
 assert.equal(calls,64);assert.equal(report.records.length,64);assert.equal(report.missing.length,0);
 assert.equal(stats.completeSeedBlocks,8);assert.equal(stats.eligibleForExploratoryIntervals,true);
 assert.equal(stats.pooled[0].mean,1);assert.deepEqual(stats.pooled[0].ci9875,[1,1]);
 assert.equal(stats.pooled[1].mean,1);
 assert.ok(stats.pooled[2].mean<0);assert.equal(stats.pooled[3].mean,8);
 assert.equal(stats.interactions.issued,0);
 assert.equal(stats.captureTotal,128);assert.equal(stats.captureSeeds,8);
 assert.equal(stats.adoption,'not-authorized-development-only');
 const wrongHash=structuredClone(report);wrongHash.fileHashes[g.id]='0'.repeat(64);
 assert.throws(()=>analyze(wrongHash),/record hash mismatch/);
 const missing=structuredClone(report);missing.records.pop();delete missing.fileHashes[plan.at(-1).id];missing.missing=[plan.at(-1).id];
 const partial=analyze(missing);assert.equal(partial.eligibleForExploratoryIntervals,false);
 assert.ok(partial.pooled.every(x=>x.ci95===null));
 // Abnormal outcomes remain missing for comparisons, never imputed as zeros.
 const abnormal=fixture(g);abnormal[0]={...abnormal[0],normal:false,kind:'review-required',metrics:null};
 assert.equal(metricsFromRow(abnormal[0],g),null);
 assert.throws(()=>metricsFromRow({...abnormal[0],metrics:{issued:0}},g),/abnormal metrics/);
}finally{rmSync(dir,{recursive:true,force:true});}
// One actual three-team group tests the allocation serialization and metric consistency.
const g3=plan.find(g=>g.profile==='reference'&&g.teamCount===3&&g.seed===100054);
const actual={schema:groupSchema,origin,group:g3,rows:runGroup(g3)};
assert.ok(actual.rows.every(r=>r.normal));
assert.equal(check(actual,g3,origin),actual);
console.log('PHASE5_B_BATCH persistence, statistics, real 3-team record checks passed');
