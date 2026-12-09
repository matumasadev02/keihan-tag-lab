import assert from 'node:assert/strict';
import {chooseP04Sub,fixedSubSystem} from './p04-sub-policy.mjs';
import {runInning} from './vertical-slice.mjs';
import {runClockedPair} from './clocked-pair.mjs';
import {runThreeCycle} from './three-cycle.mjs';
const own={at:2,cap:12,runner:'A',position:{mode:'station',stationId:'a'},slot:null,waitUntil:0,mainSampleAt:2};
assert.deepEqual(chooseP04Sub(own),{kind:'request',generation:'auto-2',actor:'A'});
assert.equal(chooseP04Sub({...own,waitUntil:3}),null);
assert.equal(chooseP04Sub({...own,at:8}),null);
assert.equal(chooseP04Sub({...own,position:{mode:'walking'}}),null);
const active={generation:'g',phase:'active',phaseAt:1,deadline:4};
assert.equal(chooseP04Sub({...own,slot:active}),null);
assert.equal(fixedSubSystem({...own,slot:active,verified:false}),null);
assert.equal(fixedSubSystem({...own,slot:active,verified:true}).kind,'sub-achieve');
const seeds=Array.from({length:32},(_,i)=>Math.imul(i,0x9e3779b9)>>>0);
let achieved=0,requests=0,accepted=0;
for(const teamCount of [2,3]){
  for(const seed of seeds){
    const opts={seed,teamCount,runner:'A',inning:'i1',encounter:'denied',visitMission:true,policyByRole:{runner:'P04',hunter:'P02'},autoSub:true};
    const x=runInning(opts),y=runInning({...opts,autoSubVerified:false}),noSub=runInning({...opts,autoSub:false});
    assert.deepEqual(x,runInning(opts));
    assert.equal(x.kind,'normal');
    requests+=x.subRows.filter(r=>r.kind==='request').length;
    accepted+=x.subRows.filter(r=>r.kind==='accept').length;
    achieved+=x.subRows.filter(r=>r.kind==='sub-achieve').length;
    assert.ok(y.subRows.every(r=>r.kind!=='sub-achieve'));
    assert.deepEqual(x.decisionTrace.filter(d=>d.team!=='A'),noSub.decisionTrace.filter(d=>d.team!=='A'));
    assert.deepEqual(x.notices,noSub.notices);
    assert.ok(x.subRows.every(r=>r.tick<12));
  }
  const run=teamCount===2?runClockedPair:runThreeCycle;
  const opts={K:8,Q:8,encounter:'denied',policyByRole:{runner:'P04',hunter:'P02'},missionByRunner:{A:{visitMission:true,autoSub:true}},subPoint:1};
  const cases=seeds.map(seed=>run({...opts,seed}));
  assert.ok(cases.every(x=>x.kind==='normal'));
  const i=cases.findIndex(x=>x.innings.some(i=>i.runner==='A'&&i.sub.some(s=>s.result.status==='achieved')));
  assert.ok(i>=0);
  assert.deepEqual(cases[i].missionRanking.groups,[['A'],teamCount===2?['B']:['B','C']]);
  assert.equal(run({...opts,seed:seeds[i],safetyAt:1}).missionRanking.groups,null);
  assert.deepEqual(run({...opts,seed:seeds[i],subPoint:0}).missionRanking.groups,[teamCount===2?['A','B']:['A','B','C']]);
}
assert.ok(requests>0&&accepted>0&&achieved>0);
assert.throws(()=>runInning({seed:0,runner:'A',inning:'i1',autoSub:true}),TypeError);
console.log('P04 sub checks passed: '+requests+' requests, '+accepted+' accepts, '+achieved+' achievements');
