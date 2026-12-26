import test from 'node:test';
import assert from 'node:assert/strict';
import {channel} from './h4-unknown.mjs';

const scope={match:'m',inning:'i1',runner:'A'};
const frame=slot=>({slot,teamId:'A',region:'group-a',observedAt:slot});
const proof=through=>({...scope,through,receivedAt:through,issuer:'synthetic-clock',verified:true,continuing:true});
const unknown=slot=>({...frame(slot),region:null,observedAt:null});
const tick=(at=60,proofs=[proof(at)])=>({at,frame:frame(at),proofs});
const once=proofs=>channel(scope,[60])(tick(60,proofs));

test('only this issuer, match, inning, runner and exact tick can confirm',()=>{
  assert.deepEqual(once([proof(60)]),frame(60));
  assert.deepEqual(once([]),unknown(60));
  for(const change of [{issuer:'client'},{match:'m2'},{inning:'i2'},{runner:'B'},{through:59},{through:61},
    {verified:false},{receivedAt:59},{receivedAt:61},{receivedAt:null},{continuing:null},{continuing:false}]){
    assert.deepEqual(once([{...proof(60),...change}]),unknown(60));
  }
});
test('duplicates agree, conflicting trusted confirmations withhold in either order',()=>{
  const yes=proof(60),no={...yes,continuing:false};
  assert.deepEqual(once([yes,yes]),frame(60));
  for(const pair of [[yes,no],[no,yes]])assert.deepEqual(once(pair),unknown(60));
  assert.deepEqual(once([yes,{...no,receivedAt:61}]),frame(60));
});
test('early and late records never override an on-time confirmation',()=>{
  const valid=proof(60);
  for(const receivedAt of [59,61])for(const continuing of [true,false]){
    const other={...valid,receivedAt,continuing};
    for(const pair of [[valid,other],[other,valid]])assert.deepEqual(once(pair),frame(60));
  }
});
test('missing proof does not stop play or allow later backfill',()=>{
  const send=channel(scope,[60,120,180]);
  assert.deepEqual(send(tick(60,[])),unknown(60));
  assert.equal(send(tick(60)),null);
  assert.equal(send(tick(61)),null);
  assert.deepEqual(send(tick(120,[{...proof(60),receivedAt:120}])),unknown(120));
  assert.deepEqual(send(tick(180)),frame(180));
  assert.equal(send(tick(180)),null);
});
test('safety, eligible receipt or cap overrides publication and stays stopped',()=>{
  for(const stop of [{safety:true},{eligibleStop:true},{cap:true},{safety:true,eligibleStop:true}]){
    for(const at of [59,60]){
      const send=channel(scope,[60,120]);
      assert.equal(send({...tick(at),...stop}),null);
      assert.equal(send(tick(60)),null);
      assert.equal(send(tick(120)),null);
    }
  }
});
test('only the scheduled runner frame is public to both hunters',()=>{
  const send=channel(scope,[60,120]);
  assert.throws(()=>send(tick(120)));
  assert.throws(()=>send({...tick(),frame:{...frame(60),teamId:'B'}}));
  const output=send({...tick(),frame:{...frame(60),claim:true,privateDestination:'secret'}});
  assert.deepEqual(output,frame(60));
  assert(Object.isFrozen(output));
  assert.throws(()=>{output.region='other';});
  assert.deepEqual(send({...tick(120),frame:unknown(120)}),unknown(120));
});
