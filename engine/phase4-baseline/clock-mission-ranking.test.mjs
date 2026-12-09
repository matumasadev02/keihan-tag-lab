import assert from 'node:assert/strict';
import {runClockedPair} from './clocked-pair.mjs';
import {runThreeCycle} from './three-cycle.mjs';
const script=[{at:0,kind:'request',generation:'g',actor:'A'},
  {at:1,kind:'offer',generation:'g',actor:'S'},
  {at:2,kind:'accept',generation:'g',actor:'A'},
  {at:4,kind:'sub-achieve',generation:'g',actor:'A',verified:true},
  {at:3,kind:'sub-achieve',generation:'g',actor:'A',verified:true}];
// At least one seed reaches a verified station presence while the slot is active.
const seeds=Array.from({length:32},(_,i)=>Math.imul(i,0x9e3779b9)>>>0);
for(const count of [2,3]){
  const run=count===2?runClockedPair:runThreeCycle;
  const make=seed=>({seed,encounter:'denied',K:8,Q:8,missionByRunner:{A:{subScript:script,visitMission:true}},subPoint:1});
  const cases=seeds.map(seed=>run(make(seed)));
  assert.ok(cases.every(x=>x.kind==='normal'));
  const index=cases.findIndex(x=>x.innings.some(i=>i.runner==='A'&&i.sub.some(s=>s.result.status==='achieved')));
  assert.ok(index>=0,'fixture must earn sub reward');
  const x=cases[index],args=make(seeds[index]);
  assert.deepEqual(run(args),x);
  assert.equal(x.missionRanking.kind,'candidate-only');
  assert.deepEqual(x.missionRanking.groups,[['A'],count===2?['B']:['B','C']]);
  assert.equal(x.missionRanking.runnerTotals.A,'216');
  const noReward=run({...args,subPoint:0});
  assert.deepEqual(noReward.missionRanking.groups,[count===2?['A','B']:['A','B','C']]);
  assert.deepEqual(noReward.ledger,x.ledger);
  assert.deepEqual(noReward.resourceLedger,x.resourceLedger);
  assert.ok(x.resourceLedger.length&&x.resourceLedger.every(r=>r.charge===0));
  const a=x.innings.find(i=>i.runner==='A'),start=x.timeline.find(e=>e.kind==='start'&&e.inning===a.inning).at;
  const sub=a.sub.find(s=>s.result.status==='achieved');
  assert.ok([start+3,start+4].includes(sub.result.t));
  assert.equal(a.main.length,1);
  assert.equal(run({...args,safetyAt:1}).missionRanking.kind,'hold');
  assert.equal(run({...args,readiness:Array.from({length:count},(_,i)=>i!==1)}).missionRanking.groups,null);
}
console.log('Clocked mission ranking checks passed');
