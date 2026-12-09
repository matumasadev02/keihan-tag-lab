import assert from 'node:assert/strict';
import {runClockedPair} from './clocked-pair.mjs';
import {runThreeCycle} from './three-cycle.mjs';
import {runFixtureBatch} from './fixture-run-output.mjs';
import {resumeFixtureBatch} from './fixture-checkpoint.mjs';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const codeVersion='affa507783e40185bafe6169cfa5b012828c69db';
const seeds=Array.from({length:16},(_,i)=>Math.imul(i,0x9e3779b9)>>>0);
let normal=0,hold=0,captures=0,caps=0;
for(const teamCount of [2,3]){
 const teams=teamCount===2?['A','B']:['A','B','C'];
 const run=teamCount===2?runClockedPair:runThreeCycle;
 for(const runner of ['P01','P02','P04'])for(const hunter of ['P01','P02','P03']){
  const missionByRunner=Object.fromEntries(teams.map(t=>[t,{visitMission:true,regionOptions:{delay:1,maxAge:2,verified:true},autoSub:runner==='P04'}]));
  const options={K:8,Q:16,policyByRole:{runner,hunter},extendedRailFixture:true,missionByRunner,subPoint:1};
  for(const seed of seeds){
   for(const encounter of ['denied','verified','unknown']){
    const args={...options,seed,encounter},x=run(args);
    assert.deepEqual(x,run(args));
    const groups=x.missionRanking.groups;
    if(x.kind==='normal'){
     normal++;assert.ok(groups);assert.equal(x.innings.length,teamCount);
     assert.equal(x.ledger.settlements.length,teamCount);
     assert.deepEqual(groups.flat().sort(),teams);
     assert.equal(new Set(x.innings.map(i=>i.runner)).size,teamCount);
     for(const i of x.innings){
      assert.equal(i.kind,'normal');assert.ok(i.L>=0&&i.L<=i.T);
      if(i.reason==='capture')captures++;else if(i.reason==='cap')caps++;else assert.fail('unexpected normal reason');
      const start=x.timeline.find(t=>t.inning===i.inning&&t.kind==='start').at;
      const stop=x.timeline.find(t=>t.inning===i.inning&&t.kind==='stop').at;
      const close=x.timeline.find(t=>t.inning===i.inning&&t.kind==='close').at;
      const settle=x.timeline.find(t=>t.inning===i.inning&&t.kind==='settlement').at;
      assert.equal(i.terminal,start+i.L);assert.ok(i.terminal<=stop&&stop<close&&close<settle);
     }
    }else{hold++;assert.equal(groups,null);}
    assert.ok(x.resourceLedger.every(r=>r.charge===0));
    assert.equal(new Set(x.resourceLedger.map(r=>r.id)).size,x.resourceLedger.length);
   }
  }
  const safety=run({...options,seed:42,encounter:'denied',safetyAt:1});
  assert.equal(safety.missionRanking.groups,null);assert.equal(safety.ledger.settlements.length,0);
  const blocked=run({...options,seed:42,encounter:'denied',readiness:teams.map((_,i)=>i!==1)});
  assert.equal(blocked.missionRanking.groups,null);assert.equal(blocked.ledger.settlements.length,1);
 }
}
assert.ok(normal>0&&hold>0&&captures>0&&caps>0);
const dir=mkdtempSync(join(tmpdir(),'phase4-cross-lane-'));
try{
 for(const teamCount of [2,3]){
  const input={codeVersion,teamCount,seeds:[0,42],options:{encounter:'denied',extendedRailFixture:true,
    policyByRole:{runner:'P04',hunter:'P03'},missionByRunner:{A:{autoSub:true,visitMission:true,regionOptions:{delay:1,maxAge:2,verified:true}}},subPoint:1}};
  const full=runFixtureBatch(input);
  assert.equal(resumeFixtureBatch(input,{directory:dir,maxNew:1}).kind,'partial');
  const resumed=resumeFixtureBatch(input,{directory:dir});
  assert.equal(resumed.kind,'complete');assert.deepEqual(resumed.records,full.records);
 }
}finally{rmSync(dir,{recursive:true,force:true});}
console.log('Step 2 cross-lane regression: '+normal+' normal matches, '+hold+' holds, '+captures+' captures, '+caps+' caps');
