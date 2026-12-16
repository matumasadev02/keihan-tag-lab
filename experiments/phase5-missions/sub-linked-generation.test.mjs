import test from 'node:test';
import assert from 'node:assert/strict';
import {initialSub} from '../../engine/phase4-baseline/sub-admission.mjs';
import {adjudicateInning} from '../../engine/adjudication/adjudicate.mjs';
import {generateLinkedFixture} from './sub-linked-generation.mjs';

const initial=initialSub({inning:'i1',runner:'A',waitSeconds:6});
const parent={inning:'i1',id:'m1',start:0,deadline:8};
const candidates=[{id:'b',firstAttemptVerified:true},{id:'a',firstAttemptVerified:true}];
const base={at:1,cap:12,generation:'g',seed:42,parent,activity:{request:true,offer:true},candidates};
const generate=(extra={})=>generateLinkedFixture(initial,{...base,...extra});
const config={inning:'i1',s:0,T:12,hard:30,W:1,V:1,now:14,closedThrough:13,
 runner:'A',hunters:['B','C'],systemActors:['S'],mainPlan:[{id:'m1',start:0,deadline:8}]};
const event=(seq,tick,kind,target,actor='A')=>({gate:true,inning:'i1',id:'e'+seq,seq,tick,
 receipt:tick,resolvedAt:tick,verdict:'verified',kind,target,actor});
const adjudicate=rows=>adjudicateInning(config,rows);

test('one private selection is bound to parent and request generation',()=>{
 const a=generate();
 assert.equal(a.kind,'offered');
 assert.deepEqual(a.rows.map(r=>r.kind),['request','offer']);
 assert.equal(a.rows[0].parent,'m1');
 assert.deepEqual(a.privateOffer,{inning:'i1',generation:'g',parent:'m1',selectedId:a.privateOffer.selectedId,offeredAt:2});
 assert.ok(['a','b'].includes(a.privateOffer.selectedId));
 assert.equal(a.nextSeed,(Math.imul(42,1664525)+1013904223)>>>0);
 assert.deepEqual(generate({candidates:[...candidates].reverse()}),a);
 assert.equal(a.publicOutput,null);
 assert.equal(a.authorization,false);
 assert.deepEqual(initial.rows,[]);
 const result=adjudicate([...a.rows,event(3,3,'accept','g'),event(4,4,'sub-achieve','g')]);
 assert.equal(result.kind,'normal');
 assert.equal(result.sub[0].result.status,'achieved');
 const ended=adjudicate([...a.rows,event(3,3,'accept','g'),event(4,4,'main-achieve','m1'),event(5,4,'sub-achieve','g')]);
 assert.equal(ended.sub[0].result.cause,'parent-end');
});

test('missing parent, insufficient time and empty or mixed catalogue never draw',()=>{
 for(const opts of [{parent:{...parent,inning:'old'}},{at:0},{at:8},
   {activity:{request:false,offer:true}},{at:4}]){
   const a=generate(opts);
   assert.equal(a.privateOffer,null);
   assert.equal(a.nextSeed,42);
   assert.deepEqual(a.rows,[]);
 }
 for(const c of [[],[candidates[0],{id:'a',firstAttemptVerified:false}]]){
   const a=generate({candidates:c});
   assert.equal(a.kind,'generation-failed');
   assert.equal(a.privateOffer,null);
   assert.equal(a.nextSeed,42);
   assert.deepEqual(a.rows.map(r=>r.kind),['request','generation-failed']);
   assert.equal(adjudicate(a.rows).sub[0].result.attribution,'non-player');
 }
 const boundary=generate({at:3});
 assert.equal(boundary.kind,'offered');
});

test('parent ending during generation never emits offer or consumes randomness',()=>{
 const a=generate({activity:{request:true,offer:false}});
 assert.equal(a.kind,'parent-ended-or-unconfirmed');
 assert.equal(a.rows.length,1);
 assert.equal(a.nextSeed,42);
 const result=adjudicate([...a.rows,event(2,2,'main-achieve','m1')]);
 assert.equal(result.sub[0].result.cause,'parent-end');
 assert.equal(result.sub[0].result.attribution,'undetermined');
 assert.equal(a.publicOutput,null);
});
