import test from 'node:test';
import assert from 'node:assert/strict';
import {rehearse} from './phase5-final-b-analysis-gates.mjs';
test('all normal has 128 blocks and intervals, but no authorization',()=>{
 const a=rehearse('all-normal');
 assert.equal(a.overall.expected,1024);
 assert.equal(a.overall.received,1024);
 assert.equal(a.completeSeedBlocks,128);
 assert.equal(a.eligibleForSyntheticIntervals,true);
 assert.equal(a.controls.length,60);
 assert.equal(a.authorization,false);assert.equal(a.finalLocked,true);
 for(const [i,v] of a.pooled.entries()){
   assert.ok(v.ci9875.every(x=>Math.abs(x-[1,1,-1/30,4/3][i])<1e-10));
   assert.ok(a.sensitivity[i].plannedGroupBounds.every(x=>Math.abs(x-v.mean)<1e-10));
 }
});
test('missing group blocks intervals even when aggregate normal fraction passes',()=>{
 const a=rehearse('missing-one');
 assert.equal(a.overall.received,1023);
 assert.equal(a.completeSeedBlocks,127);
 assert.equal(a.eligibleForSyntheticIntervals,false);
 assert.ok(a.pooled.every(v=>v.ci9875===null));
 assert.ok(a.sensitivity[0].plannedGroupBounds[0]<1);
 assert.equal(a.sensitivity[0].plannedGroupBounds[1],1);
});
test('one abnormal row in two-team vs smaller three-team stratum',()=>{
 const a=rehearse('abnormal-two-team'),b=rehearse('abnormal-three-team');
 assert.equal(a.overall.received,1024);assert.equal(b.overall.received,1024);
 assert.equal(a.completeSeedBlocks,127);assert.equal(b.completeSeedBlocks,127);
 assert.equal(a.eligibleForSyntheticIntervals,true);
 assert.equal(b.eligibleForSyntheticIntervals,false);
 assert.equal(b.controls.filter(s=>!s.eligible).length,1);
 assert.equal(b.overall.conditions[0].abnormal,1);
 assert.equal(b.overall.conditions[0].missing,0);
 assert.ok(b.pooled.every(v=>v.ci9875===null));
});
test('no captures gives zero contrast, not an equivalence or adoption conclusion',()=>{
 const a=rehearse('no-captures');
 assert.equal(a.captureSeeds,0);
 assert.equal(a.pooled[2].mean,0);assert.equal(a.pooled[3].mean,0);
 assert.equal(a.adoption,'not-authorized-synthetic-only');
 assert.throws(()=>rehearse({records:[]}),/unknown synthetic scenario/);
});
