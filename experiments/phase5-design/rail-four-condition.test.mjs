import assert from 'node:assert/strict';
import {createBoardMatch} from '../../engine/phase4-baseline/board-match.mjs';
import {railSettings,runRailFourCondition} from './rail-four-condition.mjs';
const r=runRailFourCondition();
assert.deepEqual(runRailFourCondition(),r);
assert.equal(r.rows.length,4);
assert.ok(r.summaries.every(s=>s.summary.completePairs===4));
assert.ok(r.summaries.some(s=>s.railActions>0));
assert.equal(r.audits.length,8);assert.equal(r.groups.length,2);
const trips=new Map(r.settings.board.input.trips.map(t=>[t.tripId,t]));
for(const row of r.rows)for(const t of row.trials){
 const result=t.match.result;
 assert.equal(result.kind,'normal');assert.equal(result.innings.length,2);
 for(const [index,i] of result.boardInnings.entries()){
   const proposal=i.researchProposalTrace?.proposal;
   const main=result.innings[index].main;
   assert.equal(main.length,proposal?1:0);
   if(proposal){
     assert.equal(main[0].start,i.start+3);
     assert.equal(main[0].deadline,i.start+8);
     if(main[0].result?.status==='achieved')assert.ok(main[0].result.t>main[0].start&&main[0].result.t<main[0].deadline);
     assert.equal(i.mainNotices.length,1);
     assert.deepEqual(i.mainNotices[0].attributes,[]);
   }
   for(const e of i.events.filter(e=>e.kind==='action'&&e.position.mode==='on-train')){
     const [,tripId,fromIndex]=JSON.parse(e.actionId);
     assert.equal(e.at,trips.get(tripId).stops[fromIndex].departure);
     assert.equal(e.position.arrivalAt,trips.get(tripId).stops[fromIndex+1].arrival);
   }
 }
}
// Actual station is the second target. No movement is necessary, and
// neither the first target nor an in-transit destination counts as proof.
const base=railSettings();
const settings={...base,board:{...base.board,input:{...base.board.input,walks:[]}},starts:{runner:'d',hunters:['a','b']},
 researchLoop:{...base.researchLoop,missionMode:'M2a',initialStations:['b','d'],templates:[{id:'bd',kind:'visit-any',stationIds:['b','d']}]}};
const run=createBoardMatch(settings),scenario={teamCount:2,seed:42,encounter:'denied'};
const multi=run(scenario).result;
assert.equal(multi.kind,'normal');
assert.ok(multi.boardInnings.every(i=>i.researchProposalTrace.proposal?.stationIds.join(',')==='b,d'));
assert.ok(multi.innings.every(i=>i.main[0].result.status==='achieved'));
assert.ok(run({...scenario,visitVerified:false}).result.innings.every(i=>i.main[0].result.status==='failed'));
assert.equal(run({...scenario,safetyAt:3}).result.kind,'review-required');
console.log('RAIL_FOUR_CONDITION_SUMMARY '+JSON.stringify(r.summaries.map(s=>({id:s.id,issued:s.issued,achieved:s.achieved,railActions:s.railActions,pairs:s.summary.completePairs,meanDifference:s.summary.meanDifference}))));
console.log('RAIL_CATALOGUE_SCORES '+JSON.stringify(r.groups));
