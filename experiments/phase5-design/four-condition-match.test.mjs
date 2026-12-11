import assert from 'node:assert/strict';
import {createBoardMatch} from '../../engine/phase4-baseline/board-match.mjs';
import {runFourCondition,researchSettings} from './four-condition-match.mjs';
const r=runFourCondition();
assert.deepEqual(runFourCondition(),r);
assert.equal(r.rows.length,4);
for(const row of r.rows){
 assert.equal(row.trials.length,4);
 for(const trial of row.trials){
   const result=trial.match.result;
   assert.equal(result.kind,'normal');assert.equal(result.innings.length,2);
   assert.equal(result.ledger.settlements.length,2);
   assert.equal(new Set(result.ledger.appliedEffects).size,result.ledger.appliedEffects.length);
   for(const [idx,i] of result.boardInnings.entries()){
     assert.ok(i.researchProposalTrace);assert.equal(i.researchProposalTrace.at,3);
     assert.equal(i.researchProposalTrace.nextSeed,r.rows[0].trials.find(t=>t.metric.key===trial.metric.key).match.result.boardInnings[idx].researchProposalTrace.nextSeed);
     const m=result.innings[idx].main;
     assert.equal(m.length,i.researchProposalTrace.proposal?1:0);
     if(m.length){
       assert.equal(m[0].start,i.start+3);assert.equal(m[0].deadline,i.start+8);
       if(m[0].result.status==='achieved')assert.ok(m[0].result.t>i.start+3&&m[0].result.t<i.start+8);
       assert.equal(i.mainNotices.length,1);
       assert.ok(['achieved','pending'].includes(i.mainNotices[0].status));
       assert.deepEqual(i.mainNotices[0].attributes,[]);
     }else assert.deepEqual(i.mainNotices,[]);
     for(const x of i.researchActions){
       assert.ok(i.events.some(e=>e.kind==='action'&&e.team===x.team&&e.at===x.at&&e.actionId===x.actionId));
     }
   }
 }
}
for(const s of r.summaries)assert.equal(s.summary.completePairs,4);
const settings=researchSettings();
const run=createBoardMatch(settings),scenario={teamCount:2,seed:100024,encounter:'denied'};
const absent=createBoardMatch({...settings,researchLoop:{...settings.researchLoop,missionMode:'M2a',templates:[]}})(scenario).result;
assert.equal(absent.kind,'normal');assert.ok(absent.innings.every(i=>i.main.length===0));
assert.ok(absent.boardInnings.every(i=>i.researchProposalTrace.proposal===null&&i.mainNotices.length===0));
const unverified=run({...scenario,visitVerified:false}).result;
assert.ok(unverified.innings.every(i=>i.main[0].result.status==='failed'));
assert.ok(unverified.boardInnings.every(i=>i.mainNotices[0].status==='pending'&&i.mainNotices[0].attributes.length===0));
for(const safetyAt of [3,5,9]){
 const stopped=run({...scenario,safetyAt}).result;
 assert.equal(stopped.kind,'review-required');assert.equal(stopped.winner,null);assert.equal(stopped.innings.length,0);
 assert.equal(stopped.ledger.settlements.length,0);
 const i=stopped.boardInnings[0];assert.equal(i.events.at(-1).kind,'safety');assert.deepEqual(i.mainNotices,[]);
 if(safetyAt===3)assert.equal(i.researchProposalTrace,null);
}
const capture=createBoardMatch({...settings,starts:{runner:'a',hunters:['a','d']},facilities:['a']})({...scenario,encounter:'verified'}).result;
assert.equal(capture.kind,'normal');assert.ok(capture.innings.every(i=>i.reason==='capture'&&i.main.length===0));
assert.ok(capture.boardInnings.every(i=>i.researchProposalTrace===null&&i.mainNotices.length===0));
assert.throws(()=>run({...scenario,teamCount:3}),TypeError);
assert.throws(()=>createBoardMatch({...settings,researchLoop:{...settings.researchLoop,deadlineOffset:4}}),TypeError);
console.log('FOUR_CONDITION_SUMMARY '+JSON.stringify(r.summaries.map(s=>({id:s.id,issued:s.issued,achieved:s.achieved,pairs:s.summary.pairs,completePairs:s.summary.completePairs,meanDifference:s.summary.meanDifference}))));
