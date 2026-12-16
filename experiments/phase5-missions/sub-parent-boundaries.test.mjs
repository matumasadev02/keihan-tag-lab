// #22 / D010 / D020 / D022: existing parent lifecycle boundaries.
// No new linked-sub admission, candidate feasibility, or live authorization.
import test from 'node:test';
import assert from 'node:assert/strict';
import {adjudicateInning} from '../../engine/adjudication/adjudicate.mjs';
import {initialSub,subStep} from '../../engine/phase4-baseline/sub-admission.mjs';
import {offerIndependentFixture} from './sub-candidate-gate.mjs';

const cfg={inning:'i1',s:0,T:12,W:1,V:1,hard:30,now:14,closedThrough:13,
 runner:'A',hunters:['B','C'],systemActors:['S'],mainPlan:[{id:'m1',start:0,deadline:6}]};
const ev=(seq,tick,kind,target,actor='A',extra={})=>({gate:true,inning:'i1',id:'e'+seq,seq,
 tick,receipt:tick,resolvedAt:tick,verdict:'verified',kind,target,actor,...extra});
const req=(seq,tick,parent='m1',onParentEnd=['achieved','failed'])=>
 ev(seq,tick,'request','g','A',{deadline:tick+2,parent,onParentEnd});
const run=(rows,config=cfg)=>{
 const result=adjudicateInning(config,rows);
 assert.equal(result.kind,'normal');
 return result;
};
const active=(parent='m1',onParentEnd=['achieved','failed'])=>[
 req(1,1,parent,onParentEnd),ev(2,2,'offer','g','S',{deadline:4,challengeLength:5}),ev(3,3,'accept','g')
];

test('missing, not-yet-active, expired and wrong parent do not create a sub generation',()=>{
 for(const [rows,config] of [
   [[req(1,1)],{...cfg,mainPlan:[]}],[[req(1,0)],cfg],
   [[req(1,6)],cfg],[[req(1,1,'other')],cfg]
 ]){
   const result=run(rows,config);
   assert.deepEqual(result.sub,[]);
   assert.ok(!result.effects.some(e=>e.type==='sub'));
 }
});

test('declared parent end takes priority over same-tick sub achievement',()=>{
 for(const [tick,mainEnd] of [[4,[ev(4,4,'main-achieve','m1')]],[6,[]]]){
   const result=run([...active(),...mainEnd,ev(5,tick,'sub-achieve','g')]);
   assert.equal(result.main[0].result.status,tick===4?'achieved':'failed');
   assert.deepEqual(result.sub.map(s=>[s.id,s.result.status,s.result.cause,s.result.t]),
     [['g','expired','parent-end',tick]]);
   assert.equal(result.effects.filter(e=>e.type==='sub'&&e.entity==='g').length,1);
 }
});

test('independent and non-triggering declared dependencies retain own challenge',()=>{
 for(const [parent,ends] of [[null,[]],['m1',['failed']]]){
   const result=run([...active(parent,ends),ev(4,4,'main-achieve','m1'),ev(5,4,'sub-achieve','g')]);
   assert.equal(result.sub[0].result.status,'achieved');
 }
});

test('parent end while generating or presented releases without inventing attribution',()=>{
 for(const offered of [false,true]){
   const rows=[req(1,1)];
   if(offered)rows.push(ev(2,2,'offer','g','S',{deadline:4,challengeLength:5}));
   rows.push(ev(3,offered?3:2,'main-achieve','m1'));
   const result=run(rows);
   assert.equal(result.sub[0].result.status,'expired');
   assert.equal(result.sub[0].result.cause,'parent-end');
   assert.equal(result.sub[0].result.attribution,'undetermined');
   assert.equal(result.sub[0].result.t,offered?3:2);
 }
});

test('#577 P3: offer at+4===cap can complete an interior first attempt',()=>{
 const cap=5,initial=initialSub({inning:'i1',runner:'A',waitSeconds:6});
 const request=subStep(initial,{at:0,cap,feasible:true,command:{kind:'request',generation:'g',actor:'A'}});
 assert.equal(request.accepted,true);
 const offer=offerIndependentFixture(request.state,{at:1,cap,generation:'g',seed:42,category:'independent',
   candidates:[{id:'v',firstAttemptVerified:true}]});
 assert.equal(offer.offered,true);
 assert.equal(offer.selectedId,'v');
 assert.equal(offer.nextSeed,(Math.imul(42,1664525)+1013904223)>>>0);
 const accepted=subStep(offer.state,{at:2,cap,command:{kind:'accept',generation:'g',actor:'A'}});
 assert.equal(accepted.accepted,true);
 assert.equal(accepted.state.slot.deadline,cap);
 const completed=subStep(accepted.state,{at:4,cap,position:{mode:'station',stationId:'a'},
   command:{kind:'sub-achieve',generation:'g',actor:'A',verified:true}});
 assert.equal(completed.accepted,true);
 assert.equal(completed.state.slot,null);
 assert.throws(()=>subStep(accepted.state,{at:cap,cap}),RangeError);
});
