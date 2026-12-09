import assert from 'node:assert/strict';
import {runFixtureParallel,runFixtureIndicesParallel} from './fixture-parallel.mjs';
import {prepareFixtureBatch,runFixtureBatch} from './fixture-run-output.mjs';
const codeVersion='affa507783e40185bafe6169cfa5b012828c69db';
for(const teamCount of [2,3]){
 const input={codeVersion,teamCount,seeds:[0,42,100,123],options:{encounter:'denied',policyByRole:{runner:'P04',hunter:'P03'},
   missionByRunner:{A:{visitMission:true,autoSub:true,regionOptions:{delay:1,maxAge:2,verified:true}}},subPoint:1}};
 const serial=runFixtureBatch(input);
 for(const workers of [1,2,3]){
  const x=await runFixtureParallel(input,{workers});
  assert.deepEqual(x.records,serial.records);assert.deepEqual(x.failures,[]);
  assert.equal(x.inputHash,serial.inputHash);
 }
 const p=prepareFixtureBatch(input);
 const indices=await runFixtureIndicesParallel(p,[3,1],{workers:2});
 assert.deepEqual(indices.map(x=>x.index),[1,3]);
 assert.deepEqual(indices.map(x=>x.record),[serial.records[1],serial.records[3]]);
 await assert.rejects(()=>runFixtureIndicesParallel(p,[0,0]),TypeError);
 await assert.rejects(()=>runFixtureParallel(input,{workers:9}),TypeError);
 const held=await runFixtureParallel({...input,options:{...input.options,safetyAt:1}},{workers:2});
 assert.ok(held.records.every(r=>r.summary.status!=='normal'&&r.summary.rankGroups===null));
 const failed=await runFixtureParallel({...input,options:{...input.options,encounter:'invalid'}},{workers:2});
 assert.equal(failed.records.length,0);assert.equal(failed.failures.length,4);
 assert.deepEqual(failed.failures.map(f=>f.index),[0,1,2,3]);
}
console.log('Fixture worker serial/parallel identity checks passed');
