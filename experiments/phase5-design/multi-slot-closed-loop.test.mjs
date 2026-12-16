import test from 'node:test';
import assert from 'node:assert/strict';
import {createBoardMatch} from '../../engine/phase4-baseline/board-match.mjs';
import {researchSettings} from './four-condition-match.mjs';
import {railSettings} from './rail-four-condition.mjs';

const base=researchSettings();
const settings={...base,regionConfig:{...base.regionConfig,publicationOffsets:[1,4,7,10]},
 researchLoop:{...base.researchLoop,issueOffset:1,deadlineOffset:4,noticeOffset:4,
   fixedStation:'a',multiSlotOffsets:[1,4]}};
const scenario={teamCount:2,seed:100054,encounter:'denied'};
const run=overrides=>createBoardMatch(settings)({...scenario,...overrides}).result;
test('opt-in closed loop issues two non-overlapping plans and settles each once',()=>{
 const r=run({}),noEvidence=run({visitVerified:false});
 assert.equal(r.kind,'normal');
 assert.equal(noEvidence.kind,'normal');
 assert.deepEqual(run({}),r);
 for(const result of [r,noEvidence])for(const [j,i] of result.boardInnings.entries()){
   const settled=result.innings[j];
   assert.equal(i.researchProposalTrace,null);
   assert.deepEqual(i.researchProposalTraces.map(x=>[x.slot,x.at,x.proposal?.deadline]),[[0,1,4],[1,4,7]]);
   assert.equal(i.researchProposalTraces[1].nextSeed,(Math.imul(i.researchProposalTraces[0].nextSeed,1664525)+1013904223)>>>0);
   assert.deepEqual(settled.main.map(m=>[m.id,m.start,m.deadline]),[['m1',i.start+1,i.start+4],['m2',i.start+4,i.start+7]]);
   assert.deepEqual(i.mainNotices.map(n=>[n.main.id,n.tick]),[['m1',i.start+4],['m2',i.start+7]]);
   assert.ok(i.mainNotices.every(n=>n.attributes.length===0));
   for(const m of settled.main){
     const effect=JSON.stringify(['board-p04',i.inning,'main',m.id,'end']);
     assert.equal(result.ledger.appliedEffects.filter(e=>e===effect).length,1);
     if(m.result.status==='achieved')assert.ok(m.result.t>m.start&&m.result.t<m.deadline);
   }
 }
 assert.ok(noEvidence.innings.every(i=>i.main.every(m=>m.result.status==='failed')));
 assert.ok(noEvidence.boardInnings.every(i=>i.mainNotices.every(n=>n.status==='pending')));
});

test('legacy single-slot output and clock validation',()=>{
 const r=createBoardMatch(base)(scenario).result;
 assert.equal(r.kind,'normal');
 assert.ok(r.boardInnings.every(i=>!Object.hasOwn(i,'researchProposalTraces')&&i.researchProposalTrace.proposal));
 for(const offsets of [[1,3],[1,10],[2,4],[1,4,7],[]]){
   assert.throws(()=>createBoardMatch({...settings,researchLoop:{...settings.researchLoop,multiSlotOffsets:offsets}}),TypeError);
 }
 const stopped=run({safetyAt:4});
 assert.equal(stopped.kind,'review-required');
 assert.ok(stopped.boardInnings.every(i=>i.researchProposalTraces.length<=1));
});

test('three-team rail fixture has independent per-inning slot IDs and identical hunter notices',()=>{
 const rail=railSettings();
 const x={...settings,board:{...rail.board,input:{...rail.board.input,horizon:80}},clock:{...settings.clock,deadline:80},
   researchLoop:{...settings.researchLoop,eventMode:true,allowThreeTeams:true}};
 const result=createBoardMatch(x)({...scenario,teamCount:3}).result;
 assert.equal(result.kind,'normal');
 assert.equal(result.innings.length,3);
 for(const i of result.boardInnings){
   assert.equal(i.hunters.length,2);
   assert.deepEqual(i.researchProposalTraces.map(t=>t.slot),[0,1]);
   assert.deepEqual(i.mainNotices.map(n=>n.main.id),['m1','m2']);
   assert.ok(i.mainNotices.every(n=>n.recipients.join()===i.hunters.join()&&n.attributes.length===0));
   const rows=result.innings.find(m=>m.inning===i.inning).main;
   assert.deepEqual(rows.map(m=>m.id),['m1','m2']);
   for(const m of rows)assert.equal(result.ledger.appliedEffects.filter(e=>e===JSON.stringify(['board-p04',i.inning,'main',m.id,'end'])).length,1);
 }
});

test('empty M2 catalogue retains both slots without obligations or notifications',()=>{
 const x={...settings,researchLoop:{...settings.researchLoop,missionMode:'M2a',templates:[]}};
 const r=createBoardMatch(x)(scenario).result;
 assert.equal(r.kind,'normal');
 for(const i of r.boardInnings){
   assert.deepEqual(i.researchProposalTraces.map(t=>t.slot),[0,1]);
   assert.ok(i.researchProposalTraces.every(t=>t.proposal===null));
   assert.deepEqual(i.mainNotices,[]);
 }
 assert.ok(r.innings.every(i=>i.main.length===0));
 assert.deepEqual(r.ledger.appliedEffects,[]);
});

test('unresolved capture at initial contact blocks both generation and notice',()=>{
 const x={...settings,starts:{runner:'a',hunters:['a','d']},facilities:['a']};
 const r=createBoardMatch(x)({...scenario,encounter:'unknown'}).result;
 assert.equal(r.kind,'review-required');
 assert.ok(r.boardInnings.length>0);
 const i=r.boardInnings[0];
 assert.ok(i.records.some(e=>e.payload.classification==='hold'));
 assert.deepEqual(i.researchProposalTraces.map(t=>[t.slot,t.internalStatus,t.proposal]),
   [[0,'continuity-unconfirmed',null],[1,'continuity-unconfirmed',null]]);
 assert.deepEqual(i.mainNotices,[]);
 assert.deepEqual(r.ledger.appliedEffects,[]);
});
