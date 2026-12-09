import assert from 'node:assert/strict';
import {initialSub,subStep} from './sub-admission.mjs';
import {runMissionResourceFixture} from './mission-resource.mjs';
import {runInning} from './vertical-slice.mjs';
const cmd=(at,kind,generation,actor='A',extra={})=>({at,kind,generation,actor,...extra});
const script=[cmd(1,'request','g1'),cmd(2,'offer','g1','S'),cmd(3,'accept','g1'),
  cmd(4,'sub-interrupt','g1','S',{attribution:'non-player'}),cmd(5,'request','g2'),
  cmd(6,'offer','g2','S'),cmd(7,'reject','g2'),cmd(8,'request','g3')];
for(const teamCount of [2,3]){
  const opts={teamCount,subScript:script,waitSeconds:6};
  const x=runMissionResourceFixture(opts);
  assert.equal(x.kind,'settled');
  assert.deepEqual(x.subTrace.map(t=>t.accepted),[true,true,true,true,true,true,true,false]);
  assert.equal(x.subTrace.at(-1).reason,'wait');
  assert.deepEqual(x.source.result.sub.map(s=>[s.id,s.result.status]),[['g1','interrupted'],['g2','rejected']]);
  assert.deepEqual(x.wait.offers.map(o=>[o.generation,o.waived]),[['g1',true],['g2',false]]);
  assert.equal(x.wait.waitUntil,12);
  assert.equal(x.wait.authorization,false);
  const y=runMissionResourceFixture({...opts,subScript:script.map(c=>c.kind==='sub-interrupt'?{...c,attribution:'undetermined'}:c)});
  assert.equal(y.kind,'settled');
  assert.equal(y.subTrace.find(t=>t.at===5).reason,'wait');
  assert.equal(y.source.result.sub.length,1);
  assert.equal(y.wait.waitUntil,8);
  assert.deepEqual(runMissionResourceFixture(opts),x);
  const privacy={seed:42,runner:'A',inning:'i1',teamCount,encounter:'denied'};
  const withSub=runInning({...privacy,subScript:script});
  const without=runInning(privacy);
  assert.deepEqual(withSub.decisionTrace.filter(x=>x.team!=='A'),without.decisionTrace.filter(x=>x.team!=='A'));
  assert.deepEqual(withSub.notices,without.notices);
  assert.equal(runMissionResourceFixture({...opts,safetyAt:4}).kind,'hold');
}
let s=initialSub({inning:'i1',runner:'A',waitSeconds:3});
const step=(at,command,extra={})=>{
  const result=subStep(s,{at,command,feasible:true,position:{mode:'station',stationId:'a'},...extra});
  s=result.state;return result;
};
assert.equal(step(0,cmd(0,'request','a','B')).reason,'actor');
assert.equal(step(0,cmd(0,'request','a'),{feasible:false}).reason,'fixture-infeasible');
assert.equal(step(0,cmd(0,'request','a'),{blocked:true}).reason,'continuity-unconfirmed');
assert.equal(step(0,cmd(0,'request','a')).accepted,true);
assert.equal(step(1,cmd(1,'request','b')).reason,'slot-occupied');
assert.equal(step(1,cmd(1,'offer','a','S')).accepted,true);
assert.equal(step(2,cmd(2,'accept','a')).accepted,true);
assert.equal(step(3,cmd(3,'sub-achieve','a','A',{verified:true}),{position:{mode:'walking'}}).reason,'unverified-visit');
assert.equal(step(4,cmd(4,'sub-achieve','a','A',{verified:true})).accepted,true);
assert.equal(step(4,cmd(4,'request','b')).accepted,true);
assert.equal(step(5,cmd(5,'generation-failed','b','S')).accepted,true);
assert.equal(s.offers.length,1);
assert.equal(step(6,cmd(6,'request','b')).reason,'generation-used');
assert.equal(step(6,cmd(6,'request','c')).accepted,true);
assert.equal(step(8,cmd(8,'offer','c','S')).reason,'slot-phase');
assert.equal(step(8,cmd(8,'request','d')).reason,'fixture-infeasible');
// #326 P3: real delayed report overlaps a fixed notification slot.
const seeds=Array.from({length:128},(_,i)=>Math.imul(i,0x9e3779b9)>>>0);
let overlaps=0;
for(const encounter of ['verified','unknown']){
  for(const seed of seeds){
    const base={seed,runner:'A',inning:'i1',visitMission:true,delay:2};
    const x=runInning({...base,encounter});
    const stop=x.events.at(-1).at;
    for(const slot of [4,8]){
      if(slot>=stop||!x.records.some(r=>r.occurredAt<=slot&&r.receivedAt>slot&&r.payload.classification!=='invalid'))continue;
      assert.ok(!x.notices.some(n=>n.tick===slot));
      assert.ok(runInning({...base,encounter:'denied'}).notices.some(n=>n.tick===slot));
      overlaps++;
    }
  }
}
assert.ok(overlaps>0,'must exercise delayed capture notice suppression');
console.log('Sub admission, privacy and delayed notice checks passed; overlap cases: '+overlaps);
