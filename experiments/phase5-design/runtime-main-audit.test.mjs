import test from 'node:test';
import assert from 'node:assert/strict';
import {createBoardMatch} from '../../engine/phase4-baseline/board-match.mjs';
import {auditRuntimeMain} from '../../engine/phase4-baseline/runtime-main-audit.mjs';
import {researchSettings} from './four-condition-match.mjs';
const base=researchSettings();
const settings={...base,board:{...base.board,input:{...base.board.input,walks:[],horizon:70}},
 clock:{...base.clock,T:22,deadline:60},facilities:[],
 regionConfig:{...base.regionConfig,publicationOffsets:[1,10,11,20]},
 researchLoop:{...base.researchLoop,issueOffset:1,deadlineOffset:10,noticeOffset:10,
 fixedStation:'a',multiSlotOffsets:[1,11],linkedSubMode:true,mainEvidenceAuditMode:true}};
const scenario={teamCount:2,seed:100054,encounter:'denied'};
test('actual achieved rows agree with received-prefix notices and final direct ledger',()=>{
 const r=createBoardMatch(settings)(scenario).result;
 assert.equal(r.kind,'normal');
 for(const i of r.boardInnings){
   const a=i.mainEvidenceAudit;
   assert.equal(a.audit.kind,'offline-audited');
   assert.equal(a.evidenceCount,2);
   assert.equal(a.authorization,false);
   assert.deepEqual(a.noticeChecks.map(x=>x.consistent),[true,true]);
   assert.ok(a.audit.records.every(x=>x.status==='achieved'&&x.ledgerResponsibility==='undetermined'&&x.evidenceResponsibility==='undetermined'));
 }
 const control=createBoardMatch({...settings,researchLoop:{...settings.researchLoop,mainEvidenceAuditMode:false}})(scenario).result;
 const clean=structuredClone(r);
 for(const i of clean.boardInnings)delete i.mainEvidenceAudit;
 assert.deepEqual(clean,control);
});
test('negative evidence absent: pending notices and audit hold without inventing responsibility',()=>{
 const r=createBoardMatch({...settings,researchLoop:{...settings.researchLoop,fixedStation:'d'}})(scenario).result;
 assert.equal(r.kind,'normal');
 for(const i of r.boardInnings){
   assert.equal(i.mainEvidenceAudit.audit.reason,'missing-or-conflicting-result');
   assert.equal(i.mainEvidenceAudit.evidenceCount,0);
   assert.ok(i.mainEvidenceAudit.noticeChecks.every(x=>x.consistent));
   assert.ok(i.mainNotices.every(n=>n.status==='pending'));
 }
 const stopped=createBoardMatch(settings)({...scenario,safetyAt:3}).result;
 assert.equal(stopped.kind,'review-required');
 assert.equal(stopped.boardInnings[0].mainEvidenceAudit.audit.reason,'no-direct-settlement');
});
test('late receipt cannot justify earlier achieved notice',()=>{
 const args={match:'m',inning:'i1',revision:'r1',source:null,mainPlan:[{id:'m1',start:1,deadline:6}],
 missionRows:[{kind:'main-achieve',inning:'i1',gate:true,verdict:'verified',target:'m1',id:'e1',tick:3,resolvedAt:3,receipt:8}],
 notices:[{main:{id:'m1',deadline:6},tick:6,status:'achieved',attributes:[]}],asOf:10};
 assert.equal(auditRuntimeMain(args).audit.reason,'notice-prefix-mismatch');
 assert.equal(auditRuntimeMain({...args,notices:[{...args.notices[0],status:'pending'}]}).audit.reason,'no-direct-settlement');
});
