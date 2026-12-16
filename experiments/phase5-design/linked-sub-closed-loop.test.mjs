import test from 'node:test';
import assert from 'node:assert/strict';
import {createBoardMatch} from '../../engine/phase4-baseline/board-match.mjs';
import {initialLinkedSub,linkedSubTick,linkedWaitStation} from '../../engine/phase4-baseline/linked-sub-loop.mjs';
import {researchSettings} from './four-condition-match.mjs';

const base=researchSettings();
const settings={...base,board:{...base.board,input:{...base.board.input,walks:[],horizon:70}},
 clock:{...base.clock,T:22,deadline:60},facilities:[],
 regionConfig:{...base.regionConfig,publicationOffsets:[1,10,11,20]},
 researchLoop:{...base.researchLoop,issueOffset:1,deadlineOffset:10,noticeOffset:10,
 fixedStation:'d',multiSlotOffsets:[1,11],linkedSubMode:true}};
const scenario={teamCount:2,seed:100054,encounter:'denied'};

test('closed loop links sub achievements to both actual parent slots without public disclosure',()=>{
 const run=createBoardMatch(settings),r=run(scenario).result;
 assert.equal(r.kind,'normal');
 assert.deepEqual(run(scenario).result,r);
 for(const i of r.boardInnings){
   const settled=r.innings.find(x=>x.inning===i.inning);
   assert.deepEqual(settled.main.map(m=>[m.id,m.result.status]),[['m1','failed'],['m2','failed']]);
   assert.deepEqual(settled.sub.map(s=>[s.id,s.parent,s.result.status]),[
     ['linked-m1','m1','achieved'],['linked-m2','m2','achieved']]);
   assert.deepEqual(i.linkedSubPrivateOffers.map(o=>[o.parent,o.stationId]),[['m1','a'],['m2','a']]);
   for(const s of settled.sub)
     assert.equal(r.ledger.appliedEffects.filter(e=>e===JSON.stringify(['board-p04',i.inning,'sub',s.id,'end'])).length,1);
   assert.ok(i.mainNotices.every(n=>!JSON.stringify(n).includes('linked-')&&n.attributes.length===0));
 }
 const control=createBoardMatch({...settings,researchLoop:{...settings.researchLoop,linkedSubMode:false}})(scenario).result;
 assert.equal(control.kind,'normal');
 assert.ok(control.innings.every(i=>i.sub.length===0));
 assert.equal(r.winner,control.winner);
 assert.deepEqual(r.boardInnings.map(i=>i.mainNotices),control.boardInnings.map(i=>i.mainNotices));
 const unverified=run({...scenario,visitVerified:false}).result;
 assert.ok(unverified.innings.every(i=>i.sub.every(s=>s.result.status!=='achieved')));
});

test('parent completion blocks new sub requests and safety blocks future issuance',()=>{
 const early=createBoardMatch({...settings,researchLoop:{...settings.researchLoop,fixedStation:'a'}})(scenario).result;
 assert.equal(early.kind,'normal');
 assert.ok(early.innings.every(i=>i.main.every(m=>m.result.status==='achieved')&&i.sub.length===0));
 const stopped=createBoardMatch(settings)({...scenario,safetyAt:3}).result;
 assert.equal(stopped.kind,'review-required');
 assert.deepEqual(stopped.ledger.appliedEffects,[]);
 assert.ok(stopped.boardInnings.every(i=>i.linkedSubPrivateOffers.length===0));
});

test('sequential state: parent-end clears private objective, no invented waiver or draw',()=>{
 let s=initialLinkedSub({inning:'i1',runner:'A',seed:42});
 const parent={id:'m1',start:1,deadline:10};
 const position={mode:'station',stationId:'a',readyAt:0};
 const step=(at,patch={})=>linkedSubTick(s,{at,cap:22,parent,position,canWait:true,blocked:false,verified:true,...patch});
 s=step(2);const afterRequest=s.seed;
 assert.deepEqual(s.state.rows.map(r=>r.kind),['request']);
 s=step(3);
 assert.notEqual(s.seed,afterRequest);
 assert.equal(linkedWaitStation(s),'a');
 const prior=structuredClone(s);
 s=step(4,{parent:null});
 assert.equal(s.state.slot,null);
 assert.equal(linkedWaitStation(s),null);
 assert.deepEqual(s.state.rows,prior.state.rows);
 assert.deepEqual(s.state.offers,prior.state.offers);
 assert.equal(s.seed,prior.seed);
 assert.equal(prior.state.slot.phase,'presented');
});

test('P3: capture hold suppresses request, offer, acceptance and achievement',()=>{
 let s=initialLinkedSub({inning:'i1',runner:'A',seed:42});
 const parent={id:'m1',start:1,deadline:10};
 const position={mode:'station',stationId:'a',readyAt:0};
 const step=(at,blocked)=>linkedSubTick(s,{at,cap:22,parent,position,canWait:true,blocked,verified:true});
 const unchanged=(before,after)=>{
   assert.deepEqual(after.state.rows,before.state.rows);
   assert.deepEqual(after.state.offers,before.state.offers);
   assert.deepEqual(after.privateOffers,before.privateOffers);
   assert.equal(after.seed,before.seed);
 };
 let before=s;s=step(2,true);unchanged(before,s);assert.equal(s.state.slot,null);
 s=step(3,false);assert.equal(s.state.slot.phase,'generating');
 before=s;s=step(4,true);unchanged(before,s);assert.equal(s.state.slot.phase,'generating');
 // Separate fixture for the presented/active phases.
 s=initialLinkedSub({inning:'i1',runner:'A',seed:42});
 s=step(2,false);s=step(3,false);
 before=s;s=step(4,true);unchanged(before,s);assert.equal(s.state.slot.phase,'presented');
 s=initialLinkedSub({inning:'i1',runner:'A',seed:42});
 s=step(2,false);s=step(3,false);s=step(4,false);
 before=s;s=step(5,true);unchanged(before,s);assert.equal(s.state.slot.phase,'active');
});

test('P3: linked mode rejects unsupported scope and clock',()=>{
 for(const config of [{multiSlotOffsets:null},{maxStations:16},{linkedSubMode:'true'}]){
   assert.throws(()=>createBoardMatch({...settings,researchLoop:{...settings.researchLoop,...config}}),TypeError);
 }
 assert.throws(()=>createBoardMatch({...settings,clock:{...settings.clock,waitSeconds:2}}),TypeError);
});
