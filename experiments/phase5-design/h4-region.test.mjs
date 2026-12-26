import test from 'node:test';
import assert from 'node:assert/strict';
import {project,tally,compareSlots} from './h4-region.mjs';

const frame=Object.freeze({slot:60,teamId:'A',region:'group-a',observedAt:60});
const proof={verified:true,through:60,receivedAt:60};
const blank={slot:60,teamId:'A',region:null,observedAt:null};
test('stop overrides even current and confirmed. No publication reason in missing frames',()=>{
  for(const mode of ['current','unknown','omit']){
    assert.equal(project(frame,mode,proof,true),null);
    assert.deepEqual(project(frame,mode,proof,false),frame);
  }
  for(const p of [null,{...proof,verified:false},{...proof,through:59},{...proof,through:61},
    {...proof,receivedAt:59},{...proof,receivedAt:61}]){
    assert.deepEqual(project(frame,'unknown',p,false),blank);
    assert.deepEqual(project(frame,'unknown',p,false),project(blank,'unknown',proof,false));
    assert.equal(project(frame,'omit',p,false),null);
    assert.deepEqual(project(frame,'current',p,false),frame);
  }
});
const i={terminal:120,L:120,reason:'capture'};
const b={start:0,events:[{kind:'action',at:0},{kind:'synthetic-report',at:120},
  {kind:'action',at:120,position:{mode:'walking'}},{kind:'capture-receipt',at:121}],
  researchActions:[{at:120,predictionAudit:{required:true}}],
  regionNotices:[frame,{...frame,slot:120,observedAt:120}]};
test('adjudication excludes the action but retains cost and raw events',()=>{
  const before=structuredClone(b);
  assert.deepEqual(tally(b,i),{executed:2,effective:1,walking:1,waiting:0,'on-train':0,forecasts:1,lateForecasts:1});
  assert.deepEqual(b,before);
  assert.throws(()=>tally({...b,events:[{kind:'action',at:121},...b.events]},i));
});
test('no future report affects earlier slots. Omission leaves the previous frame',()=>{
  const [first,last]=compareSlots(b,i,[60,120,121]);
  assert.equal(first.outputs.unknown.immediate,'known');
  assert.equal(last.outputs.unknown.immediate,'unknown');
  assert.equal(last.outputs.unknown.blind,'known');
  assert.equal(last.outputs.omit.immediate,'omit');
  assert(last.previousKnown);
  assert.throws(()=>compareSlots(b,i,[60]));
});
