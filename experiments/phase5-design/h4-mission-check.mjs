import assert from 'node:assert/strict';
import {replay} from './h4-movement-replay.mjs';
import {planGroups,settingsForCondition} from './phase5-b-pilot.mjs';

// A verified visit is private input. D020 gives capture priority in settlement.
// The boundary auditor independently reconstructs first arrival and contact.
export function tiedVisit(i,t,targets,start,deadline){
 return i.reason==='capture'&&start<i.terminal&&i.terminal<deadline&&
   t.terminalEvent.at===i.terminal+1&&t.records.some(e=>
     e.kind==='capture-report'&&e.occurredAt===i.terminal&&e.receivedAt===i.terminal+1&&
     e.payload.classification==='eligible'&&targets.includes(e.payload.stationId));
}

// One-slot read-only audit. Evidence provenance and non-achievement causes remain open.
export function checkMissions(id,condition,match,{visitVerified=true,split='development'}={}){
 const movement=replay(id,condition,match,{visitVerified,split});
 const {clock,researchLoop:r}=settingsForCondition(planGroups(split).find(g=>g.id===id),condition);
 const {result,h4Trace}=match;
 assert.equal(result.kind,'normal');
 assert.equal(result.innings.length,h4Trace.length);
 let issued=0,achieved=0,notified=0,unverified=0;
 for(const [j,t] of h4Trace.entries()){
   const b=result.boardInnings[j],i=result.innings[j],s=t.start;
   assert.equal(i.inning,t.inning);
   const rows=result.timeline.filter(x=>x.inning===t.inning);
   const one=k=>{const hits=rows.filter(x=>x.kind===k);assert.equal(hits.length,1);return hits[0];};
   assert.equal(one('start').at,s);
   assert.equal(one('close').at,t.cap+clock.W);
   assert.equal(one('settlement').at,t.cap+clock.W+clock.V);
   assert.equal(one('settlement').status,'settled');
   const targets=b.researchProposalTrace?.proposal?.stationIds;
   const start=s+r.issueOffset,deadline=s+r.deadlineOffset,tick=s+r.noticeOffset;
   if(!targets){
     assert.deepEqual(i.main,[]);assert.deepEqual(t.mainNotices,[]);
     assert.deepEqual(t.generatedMissionRows,[]);assert.deepEqual(t.generatedNotices,[]);continue;
   }
   assert(targets.length&&start<t.terminalEvent.at);
   assert.equal(i.main.length,1);
   const m=i.main[0];
   assert.deepEqual([m.id,m.start,m.deadline],['m1',start,deadline]);
   issued++;
   const success=m.result?.status==='achieved';
   const expected=[];
   assert.equal(m.phase,'ended');
   if(success){
     assert.deepEqual(m.result,{status:'achieved',t:m.result.t,cause:'verified-achievement',attribution:'undetermined'});
     assert(start<m.result.t&&m.result.t<deadline&&m.result.t<i.terminal);
     achieved++;
   }else {
     unverified++;
     assert.deepEqual(m.result,withoutAchievement(deadline,i.terminal,i.reason));
   }
   const tie=!success&&split==='reserved'&&visitVerified&&tiedVisit(i,t,targets,start,deadline);
   if(success||tie){
     assert(visitVerified);
     const receipt=success?m.result.t:i.terminal;
     if(tie){
       assert.deepEqual(t.mainNotices,[]);
       assert.deepEqual(b.mainNotices,[]);
     }
     expected.push({inning:t.inning,verified:true,kind:'result',target:'m1',receipt,
       status:'achieved',responsibility:'undetermined',attributes:[]});
     const at=receipt-s;
     assert.deepEqual(t.generatedMissionRows,[{gate:true,inning:t.inning,id:'synthetic-main-visit',
       seq:1,tick:at,receipt:at,verdict:'verified',resolvedAt:at,kind:'main-achieve',target:'m1',actor:t.runner}]);
   }else assert.deepEqual(t.generatedMissionRows,[]);
   const blocked=t.records.some(e=>e.occurredAt<=tick&&(e.payload.classification==='hold'||
     (e.payload.classification==='eligible'&&e.receivedAt>tick)));
   if(tick<t.terminalEvent.at&&!blocked){
     expected.push({inning:t.inning,verified:true,kind:'continuity',through:tick,receipt:tick});
     notified++;
   }
   assert.deepEqual(t.generatedNotices,expected,'notification evidence');
   checkPublication(t,b.hunters,targets,deadline,tick,expected);
 }
 return {...movement,issued,achieved,notified,unverifiedOutcomes:unverified};
}

// This checks settlement classification only, not why the evidence was absent.
export function withoutAchievement(deadline,terminal,reason){
 if(terminal<=deadline){
   assert.equal(reason,'capture');
   return {status:'expired',t:terminal,cause:'inning-terminal',attribution:'undetermined'};
 }
 return {status:'failed',t:deadline,cause:'natural-deadline',attribution:'undetermined'};
}

export function checkPublication(t,hunters,targets,deadline,tick,events){
 const current=events.filter(e=>e.inning===t.inning&&e.verified===true&&e.receipt<=tick);
 const continuous=current.some(e=>e.kind==='continuity'&&e.through===tick&&e.receipt===tick);
 // The one-slot generator only emits verified achievements, never failure claims.
 const known=current.some(e=>e.kind==='result'&&e.target==='m1'&&e.status==='achieved');
 assert.deepEqual(t.mainNotices,continuous?[{
   recipients:hunters,tick,publicPhase:'running',safetyNotice:null,attributes:[],
   main:{id:'m1',kind:'research-visit',condition:'visit '+targets.join(' or '),deadline},
   status:known?'achieved':'pending'
 }]:[]);
}
