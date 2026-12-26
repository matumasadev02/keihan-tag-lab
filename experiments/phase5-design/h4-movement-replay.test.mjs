import {checkBoundaries} from './h4-boundaries.mjs';
import {checkMissions} from './h4-mission-check.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {planGroups,settingsForCondition} from './phase5-b-pilot.mjs';
import {createBoardMatch} from '../../engine/phase4-baseline/board-match.mjs';
import {replay,reachable} from './h4-movement-replay.mjs';

for(const teams of [2,3]){
 const g=planGroups().find(x=>x.teamCount===teams);
 for(const c of g.conditions)test('movement '+teams+' '+JSON.stringify(c),()=>{
   const settings=settingsForCondition(g,c);
   settings.researchLoop.predictionAuditMode=true;
   const match=createBoardMatch(settings)({teamCount:teams,seed:g.seed,
     researchControls:g.controls,encounter:'verified',h4Trace:true});
   const check=m=>replay(g.id,c,m);
   const out=checkBoundaries(g.id,c,match);
   verifyMissions(g,c,match,out);
   assert.equal(out.boundaryChecks.policyInputs,out.decisions);
   if(teams===2&&c.catalogueMode==='fixed'&&c.hunterMode==='belief'){
     const reject=(mutate,reason)=>{
       const copy=structuredClone(match);
       mutate(copy.h4Trace[0],copy.result.boardInnings[0],copy.result.innings[0]);
       assert.throws(()=>checkBoundaries(g.id,c,copy),reason);
     };
     reject((t,b)=>{b.runnerAvoidanceActions[0].rng^=1;},/policy choice and draw/);
     reject((t,b)=>{b.researchActions[0].actionId='invalid';},/policy choice and draw/);
     reject((t,b)=>{const p=b.researchActions[0].predictionAudit;p.required=!p.required;},/prediction requirement/);
     reject(t=>{t.decisions[0].rngBefore^=1;},/assigned random stream/);
     reject(t=>{t.decisions.find(d=>d.runnerHistory).runnerHistory[0].initialStations.pop();},/runner history/);
     reject(t=>{t.decisions.find(d=>d.beliefAudit).beliefAudit.choices[0].history.push({});},/belief history/);
     reject((t,b)=>{b.events[0].position.hidden=true;},/movement and stop sequence/);
     reject((t,b)=>{for(const x of [t,b])x.hunterNotices[0].recipientTeamId='other';},/hunter region provenance/);
     reject((t,b,i)=>{i.captureTeams=['other'];},/capture settlement/);
     reject((t,b,i)=>{
       i.main[0].result.t++;
       t.generatedMissionRows[0].tick++;
       t.generatedMissionRows[0].receipt++;
       t.generatedMissionRows[0].resolvedAt++;
       t.generatedNotices[0].receipt++;
     },/first eligible visit/);
   }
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

function verifyMissions(g,c,m,out){
   const run=x=>checkMissions(g.id,c,x);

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

import {checkPublication,withoutAchievement} from './h4-mission-check.mjs';

test('missing verification leaves the public result pending despite internal deadline failure',()=>{
 const g=planGroups()[0],c=g.conditions[0];
 const match=createBoardMatch(settingsForCondition(g,c))({teamCount:g.teamCount,seed:g.seed,
   researchControls:g.controls,encounter:'verified',h4Trace:true,visitVerified:false});
 const out=checkMissions(g.id,c,match,{visitVerified:false});
 assert(out.notified>0&&out.unverifiedOutcomes===out.issued&&out.achieved===0);
 assert.throws(()=>checkMissions(g.id,c,match));
 assert.equal(match.result.innings[0].main[0].result.status,'failed');
 assert.equal(match.h4Trace[0].mainNotices[0].status,'pending');
 match.h4Trace[0].generatedNotices[0].receipt++;
 assert.throws(()=>checkMissions(g.id,c,match,{visitVerified:false}),/notification evidence/);
});

test('capture wins ties, and private or late evidence cannot change the frame',()=>{
 assert.equal(withoutAchievement(10,10,'capture').status,'expired');
 assert.equal(withoutAchievement(10,11,'capture').status,'failed');
 const t={inning:'i1',mainNotices:[]};
 const check=events=>checkPublication(t,['B'],['x'],10,12,events);
 const continuity={inning:'i1',verified:true,kind:'continuity',through:12,receipt:12};
 const result={inning:'i1',verified:true,kind:'result',target:'m1',status:'achieved',receipt:12};
 check([result]);
 t.mainNotices=[{recipients:['B'],tick:12,publicPhase:'running',safetyNotice:null,attributes:[],
   main:{id:'m1',kind:'research-visit',condition:'visit x',deadline:10},status:'pending'}];
 check([continuity]);
 for(const change of [{receipt:13},{inning:'i2'},{verified:false},{target:'m2'}])
   check([continuity,{...result,...change}]);
 assert.throws(()=>check([continuity,result]));
 for(const change of [{status:'failed'},{attributes:['station-zone']},{secret:'x'}]){
   const initial=t.mainNotices[0];
   t.mainNotices[0]={...initial,...change};
   assert.throws(()=>check([continuity]));
   t.mainNotices[0]=initial;
 }
});
