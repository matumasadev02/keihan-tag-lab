import assert from 'node:assert/strict';
import {buildGroups,protocol,protocolHash,runShard,collect} from './balance-batch.mjs';
const dev=buildGroups(),final=buildGroups({split:'final'});
assert.equal(dev.length,64);assert.equal(final.length,1024);
assert.ok(dev.every(g=>g.modes.length===4));assert.ok(final.every(g=>g.modes.length===4));
assert.equal(new Set([...dev,...final].map(g=>g.id)).size,1088);
const ds=new Set(dev.map(g=>g.seed));assert.ok(final.every(g=>!ds.has(g.seed)));
for(const shards of [1,3,8,17]){
 const joined=Array.from({length:shards},(_,index)=>buildGroups({shards,index})).flat();
 assert.deepEqual(joined.map(g=>g.id).sort(),dev.map(g=>g.id).sort());
}
assert.throws(()=>buildGroups({shards:4,index:4}),TypeError);
assert.throws(()=>runShard({split:'final'}),/final split locked/);
assert.deepEqual(protocol.predictionOptions,{aggregatePredictionContext:true,maxPredictionStates:20000});
assert.equal(protocol.final.locked,true);assert.equal(protocolHash.length,64);
console.log('BALANCE_BATCH_PLAN '+JSON.stringify({protocolHash,developmentGroups:dev.length,developmentTrials:dev.length*4,reservedFinalGroups:final.length,reservedFinalTrials:final.length*4,finalLocked:true}));

import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const dir=mkdtempSync(join(tmpdir(),'balance-batch-'));
try{
 const group=dev[0],origin={commit:'fixture-only',protocolHash,node:'v22.fixture',platform:'linux',arch:'x64'};
 const rows=group.modes.map((mode,i)=>({profile:group.profile.id,teamCount:group.teamCount,seed:group.seed,encounter:group.encounter,mode,
 metrics:Object.fromEntries(['issued','achieved','survival','captures'].map(k=>[k,{key:JSON.stringify([group.profile.id,group.teamCount,group.seed,group.encounter]),state:i===3?'pending':'normal',value:i===3?null:0}]))}));
 const record={schema:'phase5-balance-group-v1',origin,key:group.key,rows},file=join(dir,group.id+'.json');
 writeFileSync(file,JSON.stringify(record));
 const partial=collect({out:dir});
 assert.equal(partial.complete,1);assert.equal(partial.missing.length,63);
 const comparison=partial.summary.find(x=>x.control==='public-greedy'&&x.treatment==='avoidance');
 assert.equal(comparison.metrics.survival.completePairs,0);assert.equal(comparison.metrics.survival.meanDifference,null);
 writeFileSync(file,JSON.stringify({...record,origin:{...origin,protocolHash:'wrong'}}));
 assert.throws(()=>collect({out:dir}),/protocol hash mismatch/);
 writeFileSync(file,JSON.stringify({...record,rows:rows.slice(0,3)}));
 assert.throws(()=>collect({out:dir}),/mismatched or incomplete group/);
}finally{rmSync(dir,{recursive:true,force:true});}
console.log('Balance batch partial collection, incomplete group and provenance checks passed');
