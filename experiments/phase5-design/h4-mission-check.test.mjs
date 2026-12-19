import assert from 'node:assert/strict';
import test from 'node:test';
import {planGroups,settingsForCondition} from './phase5-b-pilot.mjs';
import {createBoardMatch} from '../../engine/phase4-baseline/board-match.mjs';
import {checkMissions} from './h4-mission-check.mjs';
for(const teamCount of [2,3]){
 const g=planGroups().find(x=>x.teamCount===teamCount);
 for(const c of g.conditions)test(teamCount+JSON.stringify(c),()=>{
   const m=createBoardMatch(settingsForCondition(g,c))({teamCount,seed:g.seed,encounter:'verified',researchControls:g.controls,h4Trace:true});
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
 });
}
