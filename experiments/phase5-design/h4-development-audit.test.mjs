import test from 'node:test';
import assert from 'node:assert/strict';
import {planGroups,settingsForCondition} from './phase5-b-pilot.mjs';
import {createBoardMatch} from '../../engine/phase4-baseline/board-match.mjs';
import {auditTrace,checkStop} from './h4-development-audit.mjs';

for(const teamCount of [2,3]){
 const g=planGroups().find(g=>g.teamCount===teamCount);
 for(const c of g.conditions)test('audit '+teamCount+' '+JSON.stringify(c),()=>{
   const run=createBoardMatch(settingsForCondition(g,c));
   const scenario={teamCount,seed:g.seed,researchControls:g.controls,encounter:'verified',h4Trace:true};
   const match=run(scenario);
   const check=m=>auditTrace(g.id,c,m);
   assert(check(match).decisions>0);
   for(const mutate of [
     d=>d.input.secret='hidden',d=>d.input.publishedLocations.push({teamId:'A'}),
     d=>d.regionPrefix++,d=>d.allowedIds=[],d=>{d.input.actionHints.pop();d.legalIds.pop();}
   ]){
     const changed=structuredClone(match);
     mutate(changed.h4Trace[0].decisions.find(d=>d.team!==changed.h4Trace[0].runner));
     assert.throws(()=>check(changed));
   }
   const stopped=run({...scenario,safetyAt:0});
   assert.equal(check(stopped).decisions,0);
 });
}
test('pending report, same tick safety and late notice',()=>{
 const t={start:0,cap:100,safetyTick:null,terminalEvent:{kind:'capture-receipt',at:11},
   records:[{occurredAt:10,receivedAt:11,payload:{classification:'hold'}}],
   decisions:[],mainNotices:[],regionNotices:[],hunterNotices:[],generatedNotices:[]};
 assert.throws(()=>checkStop(t));
 t.records[0].payload.classification='eligible';
 checkStop(t,{reason:'capture',terminal:10});
 t.safetyTick=11;
 assert.throws(()=>checkStop(t));
 t.terminalEvent.kind='safety';
 checkStop(t);
 t.mainNotices.push({tick:11});
 assert.throws(()=>checkStop(t));
});

for(const teamCount of [2,3])test('private runner start before first publication '+teamCount,()=>{
 const g=planGroups().find(g=>g.teamCount===teamCount);
 const c=g.conditions[3];
 const run=station=>{
   const s=settingsForCondition(g,c);
   const runner=station??s.starts.runner;
   s.researchLoop.initialStations=[s.starts.runner,'jr_kyoto'];
   const m=createBoardMatch({...s,starts:{...s.starts,runner}})({
     teamCount,seed:g.seed,researchControls:g.controls,encounter:'denied',h4Trace:true});
   const t=m.h4Trace[0];
   const decisions=t.decisions.filter(d=>d.at===t.start);
   const hunters=decisions.filter(d=>d.team!==t.runner);
   assert.equal(hunters.length,teamCount-1);
   assert.equal(decisions.find(d=>d.team===t.runner).input.ownPosition.stationId,runner);
   assert(hunters.every(d=>d.regionPrefix===0&&d.input.mainNotices.length===0));
   return {runner,hunters};
 };
 const first=run(),second=run('jr_kyoto');
 assert.notEqual(first.runner,second.runner);
 assert.deepEqual(first.hunters,second.hunters);
});
