import assert from 'node:assert/strict';
import {replay} from './h4-movement-replay.mjs';
import {planGroups,settingsForCondition} from './phase5-b-pilot.mjs';

// One-slot development only. Evidence provenance and non-achievement causes remain open.
export function checkMissions(id,condition,match){
 const movement=replay(id,condition,match);
 const {clock,researchLoop:r}=settingsForCondition(planGroups().find(g=>g.id===id),condition);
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
     assert.deepEqual(t.generatedMissionRows,[]);continue;
   }
   assert(targets.length&&start<t.terminalEvent.at);
   assert.equal(i.main.length,1);
   const m=i.main[0];
   assert.deepEqual([m.id,m.start,m.deadline],['m1',start,deadline]);
   issued++;
   const success=m.result?.status==='achieved';
   if(success){
     achieved++;
     const at=m.result.t-s;
     assert(start<m.result.t&&m.result.t<deadline&&m.result.t<i.terminal);
     assert.deepEqual(t.generatedMissionRows,[{gate:true,inning:t.inning,id:'synthetic-main-visit',
       seq:1,tick:at,receipt:at,verdict:'verified',resolvedAt:at,kind:'main-achieve',target:'m1',actor:t.runner}]);
   }else {unverified++;assert.deepEqual(t.generatedMissionRows,[]);}
   if(tick>=t.terminalEvent.at)assert.deepEqual(t.mainNotices,[]);
   else {
     assert.equal(t.mainNotices.length,1);
     const n=t.mainNotices[0];
     assert.deepEqual(n.recipients,b.hunters);
     assert.equal(n.tick,tick);
     assert.deepEqual(n.main,{id:'m1',kind:'research-visit',condition:'visit '+targets.join(' or '),deadline});
     assert.equal(n.status==='achieved',success);
     notified++;
   }
 }
 return {...movement,issued,achieved,notified,unverifiedOutcomes:unverified};
}
