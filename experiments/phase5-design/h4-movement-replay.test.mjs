import {checkMissions} from './h4-mission-check.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {planGroups,settingsForCondition} from './phase5-b-pilot.mjs';
import {createBoardMatch} from '../../engine/phase4-baseline/board-match.mjs';
import {replay,reachable} from './h4-movement-replay.mjs';

for(const teams of [2,3]){
 const g=planGroups().find(x=>x.teamCount===teams);
 for(const c of g.conditions)test('movement '+teams+' '+JSON.stringify(c),()=>{
   const match=createBoardMatch(settingsForCondition(g,c))({teamCount:teams,seed:g.seed,
     researchControls:g.controls,encounter:'verified',h4Trace:true});
   const check=m=>replay(g.id,c,m);
   verifyMissions(g,c,match);
   const out=check(match);
   assert.equal(out.checked,out.decisions);
   assert(out.checked>0&&out.finalLocked&&!out.authorization&&out.decision==='hold');
   const changed=structuredClone(match);
   const d=changed.h4Trace[0].decisions[0];
   d.context.kind='walk';
   assert.throws(()=>check(changed));
   const altered=structuredClone(match);
   const t=altered.h4Trace[0],a=altered.result.boardInnings[0].runnerAvoidanceActions[0];
   a.missionActive=!a.missionActive;
   assert.throws(()=>check(altered),/mission activity/);
   const row=t.decisions.find(x=>x.team===t.runner);
   a.missionActive=!a.missionActive;
   row.allowedIds.push(row.actionId);
   a.allowedIds=[...row.allowedIds];
   assert.throws(()=>check(altered));
   console.log({teams,checked:out.checked,active:out.active,fallback:out.fallback});
 });
}

test('all feasible first actions, inclusive last tick, budget and unreachable fallback',()=>{
 const state={station:'a',at:0};
 const options=new Map([['quick',{station:'b',at:1}],['last',{station:'c',at:2}],
   ['late',{station:'c',at:3}],['dead',{station:'d',at:1}]]);
 const moves=node=>new Map(node.station==='b'?[['walk',{station:'c',at:2}]]:[]);
 assert.deepEqual(reachable(moves,state,options,['c'],2,10),['last','quick']);
 assert.deepEqual(reachable(moves,state,options,['a'],2,10),['wait']);
 assert.equal(reachable(moves,state,options,['c'],2,1),null);
 assert.equal(reachable(moves,state,options,['c'],1,10),null);
});

function verifyMissions(g,c,m){
   const run=x=>checkMissions(g.id,c,x);
   const out=run(m);
   assert.equal(out.decision,'hold');
   const bad=structuredClone(m);
   bad.result.timeline.find(e=>e.kind==='settlement').at++;
   assert.throws(()=>run(bad));
   if(out.achieved){
     const changed=structuredClone(m);
     changed.h4Trace.flatMap(t=>t.generatedMissionRows)[0].gate=false;
     assert.throws(()=>run(changed));
   }
   if(out.notified){
     const changed=structuredClone(m);
     changed.h4Trace.flatMap(t=>t.mainNotices)[0].tick++;
     assert.throws(()=>run(changed));
   }
}
