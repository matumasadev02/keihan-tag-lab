import test from 'node:test';
import assert from 'node:assert/strict';
import {initialSub,subStep} from '../../engine/phase4-baseline/sub-admission.mjs';
import {offerIndependentFixture} from './sub-candidate-gate.mjs';

const initial=initialSub({inning:'i1',runner:'A',waitSeconds:6});
const request=subStep(initial,{at:0,cap:12,feasible:true,command:{kind:'request',generation:'g1',actor:'A'}});
assert.equal(request.accepted,true);
const base={at:1,cap:12,generation:'g1',seed:42,category:'independent',
 candidates:[{id:'a',firstAttemptVerified:true},{id:'b',firstAttemptVerified:true}]};
const offer=(overrides={})=>offerIndependentFixture(request.state,{...base,...overrides});

test('all candidates verified before one private deterministic draw',()=>{
 const a=offer();
 assert.equal(a.offered,true);
 assert.ok(['a','b'].includes(a.selectedId));
 assert.equal(a.nextSeed,(Math.imul(42,1664525)+1013904223)>>>0);
 assert.deepEqual(offer({candidates:[...base.candidates].reverse()}),a);
 assert.equal(a.state.slot.phase,'presented');
 assert.deepEqual(a.state.offers,[{generation:'g1',offeredAt:1,until:7,waived:false}]);
 assert.equal(a.publicOutput,null);
 assert.equal(request.state.slot.phase,'generating');
});

test('empty, mixed or too late catalogue never redraws or creates a wait',()=>{
 for(const overrides of [{candidates:[]},{candidates:[base.candidates[0],{id:'b',firstAttemptVerified:false}]},{cap:4}]){
   const a=offer(overrides);
   assert.equal(a.accepted,true);
   assert.equal(a.offered,false);
   assert.equal(a.selectedId,null);
   assert.equal(a.nextSeed,42);
   assert.equal(a.publicOutput,null);
   assert.deepEqual(a.state.offers,[]);
   assert.equal(a.state.slot,null);
   assert.equal(a.state.rows.at(-1).kind,'generation-failed');
   const retry=subStep(a.state,{at:2,cap:12,feasible:true,command:{kind:'request',generation:'g2',actor:'A'}});
   assert.equal(retry.accepted,true);
 }
});

test('stale generation, unconfirmed continuity and repeated offer do not draw',()=>{
 const a=offer({generation:'other'});
 const b=offer({blocked:true});
 for(const x of [a,b]){
   assert.equal(x.accepted,false);
   assert.equal(x.nextSeed,42);
   assert.equal(x.selectedId,null);
   assert.deepEqual(x.state.offers,[]);
   assert.equal(x.state.slot.generation,'g1');
 }
 const first=offer();
 const replay=offerIndependentFixture(first.state,base);
 assert.equal(replay.accepted,false);
 assert.equal(replay.nextSeed,42);
 assert.deepEqual(replay.state,first.state);
});

test('wrong category, duplicate IDs and extra fields fail closed',()=>{
 assert.throws(()=>offer({category:'main-linked'}),TypeError);
 assert.throws(()=>offer({candidates:[base.candidates[0],base.candidates[0]]}),TypeError);
 assert.throws(()=>offer({candidates:[{...base.candidates[0],private:'x'}]}),TypeError);
});
