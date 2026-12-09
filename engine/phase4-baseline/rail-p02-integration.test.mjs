import assert from 'node:assert/strict';
import {runInning} from './vertical-slice.mjs';
const base={runner:'A',inning:'i1',encounter:'denied',extendedRailFixture:true};
const seeds=Array.from({length:64},(_,i)=>Math.imul(i,0x9e3779b9)>>>0);
let through=0,misses=0,difference=0;
for(const seed of seeds){
 const x=runInning({...base,seed});
 for(const e of x.events.filter(e=>e.mode==='rail-continue')){
   through++;
   assert.ok(!x.records.some(r=>r.occurredAt===e.at&&r.ownerId===e.team));
 }
 const missed=runInning({...base,seed,missedTransferTeam:'A'});
 for(const e of missed.events.filter(e=>e.kind==='missed-transfer')){
   misses++;assert.equal(e.position.mode,'transfer');assert.equal(e.position.readyAt,e.at+1);
   assert.ok(!missed.events.some(a=>a.at===e.at&&a.team===e.team&&a.kind==='action'));
 }
 const p={...base,seed,teamCount:3,policyByRole:{runner:'P02',hunter:'P02'},regionOptions:{delay:1,maxAge:2,verified:true}};
 const y=runInning(p);
 assert.equal(y.kind,'normal');assert.deepEqual(y,runInning(p));
 assert.ok(y.decisionTrace.every(d=>d.team!=='A'||d.input.regionNotices.length===0));
 const z=runInning({...p,hunterStart:'c',secondHunterStart:'b'});
 assert.deepEqual(y.decisionTrace.filter(d=>d.team==='A'),z.decisionTrace.filter(d=>d.team==='A'));
 if(JSON.stringify(y.events)!==JSON.stringify(runInning({...p,policyByRole:{runner:'P01',hunter:'P01'}}).events))difference++;
}
assert.ok(through>0,'continued train must occur');
assert.ok(misses>0,'missed transfer must occur');
assert.ok(difference>0,'P02 must change some trajectories');
console.log('Rail/P02 integration checks passed: '+through+' continuations, '+misses+' missed transfers, '+difference+' policy differences');
