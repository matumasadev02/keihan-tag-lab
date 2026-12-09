import assert from 'node:assert/strict';
import {runClockedPair} from './clocked-pair.mjs';
import {runThreeCycle} from './three-cycle.mjs';
import {runInning} from './vertical-slice.mjs';
const seeds=Array.from({length:32},(_,i)=>Math.imul(i,0x9e3779b9)>>>0);
for(const count of [2,3]){
 const run=count===2?runClockedPair:runThreeCycle;
 let differences=0;
 for(const seed of seeds){
  const args={seed,K:8,Q:8,encounter:'denied',extendedRailFixture:true,policyByRole:{runner:'P02',hunter:'P02'},
   missionByRunner:{A:{visitMission:true,regionOptions:{delay:1,maxAge:2,verified:true}}},subPoint:0};
  const x=run(args);
  assert.equal(x.kind,'normal');
  assert.deepEqual(x,run(args));
  assert.equal(x.ledger.settlements.length,count);
  assert.deepEqual(x.missionRanking.groups,[count===2?['A','B']:['A','B','C']]);
  assert.ok(x.resourceLedger.every(r=>r.charge===0));
  for(const i of x.innings){
   const start=x.timeline.find(e=>e.inning===i.inning&&e.kind==='start').at;
   const relative=runInning({seed,teamCount:count,runner:i.runner,inning:i.inning,encounter:'denied',extendedRailFixture:true,
     policyByRole:args.policyByRole,...(args.missionByRunner[i.runner]??{})});
   assert.equal(i.terminal,start+relative.L);
   const actual=x.resourceLedger.filter(r=>JSON.parse(r.id)[1]===i.inning).map(r=>[r.team,r.at-start,r.mode]);
   const expected=relative.events.filter(e=>e.kind==='action'&&['walking','on-train'].includes(e.position.mode)).map(e=>[e.team,e.at,e.position.mode]);
   assert.deepEqual(actual,expected);
   if(i.runner==='A')assert.equal(i.main[0].result.status,relative.generatedMissionRows.length?'achieved':'failed');
  }
  const p01=run({...args,policyByRole:{runner:'P01',hunter:'P01'}});
  if(JSON.stringify(x.resourceLedger)!==JSON.stringify(p01.resourceLedger))differences++;
  const held=run({...args,safetyAt:1});
  assert.equal(held.missionRanking.groups,null);
 }
 assert.ok(differences>0);
}
console.log('Clocked P02 and mission integration checks passed');
