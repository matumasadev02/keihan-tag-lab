import test from 'node:test';
import assert from 'node:assert/strict';
import {createBoardMatch} from '../../engine/phase4-baseline/board-match.mjs';
import {researchSettings} from './four-condition-match.mjs';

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
