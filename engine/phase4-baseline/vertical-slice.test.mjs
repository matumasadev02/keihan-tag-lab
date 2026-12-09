import assert from 'node:assert/strict';
import {p01,runInning,runMatch} from './vertical-slice.mjs';
const hints=[{actionId:'a'},{actionId:'b'},{actionId:'c'}];
assert.deepEqual(p01({actionHints:hints},42),p01({actionHints:hints},42));
assert.ok(hints.some(h=>h.actionId===p01({actionHints:hints},42).actionId));
assert.throws(()=>p01({actionHints:[]},42));
const cap=runMatch({seed:42,encounter:'denied'});
assert.equal(cap.winner,'tie');
assert.equal(cap.innings.length,2);
assert.deepEqual(cap.innings.map(i=>i.runner),['A','B']);
assert.ok(cap.innings.every(i=>i.kind==='normal'&&i.reason==='cap'&&i.L===i.T));
assert.ok(cap.innings.every(i=>i.records.length===0));
assert.deepEqual(runMatch({seed:42,encounter:'denied'}),cap);
// Spread fixture seeds across the 32-bit domain instead of adjacent LCG states.
const seeds=Array.from({length:64},(_,i)=>Math.imul(i,0x9e3779b9)>>>0);
const matches=seeds.map(seed=>runMatch({seed,encounter:'verified'}));
const all=matches.flatMap(m=>m.innings);
assert.ok(all.some(i=>i.kind==='normal'&&i.reason==='capture'));
assert.ok(all.some(i=>i.events.some(e=>e.position?.mode==='on-train')));
assert.ok(all.some(i=>i.events.some(e=>e.position?.mode==='walking')));
assert.ok(all.some(i=>i.events.some(e=>e.position?.mode==='waiting')));
assert.ok(all.some(i=>i.events.some(e=>e.mode==='transfer')));
assert.ok(all.every(i=>i.events.every((e,k)=>k===0||e.at>=i.events[k-1].at)));
assert.ok(all.every(i=>i.kind==='normal'||i.score===null));
assert.ok(matches.every(m=>m.innings.every(i=>i.kind==='normal')||m.winner===null));
for(const i of all.filter(i=>i.reason==='capture')){
  const report=i.records.find(r=>r.payload.classification==='eligible');
  assert.equal(i.L,report.occurredAt);
  assert.equal(i.events.at(-1).at,report.receivedAt);
}
const stopped=runMatch({seed:42,encounter:'denied',safetyAt:4});
assert.equal(stopped.winner,null);
assert.ok(stopped.innings.every(i=>i.kind==='exception'&&i.score===null));
const holds=seeds.map(seed=>runInning({seed,runner:'A',inning:'i1',encounter:'unknown'}));
assert.ok(holds.some(i=>i.kind==='review-required'&&i.score===null));
assert.ok(holds.every(i=>i.records.every(r=>r.payload.classification==='hold')));
console.log('P01 vertical-slice checks passed; 64 fixed seeds, 128 paired innings and 64 hold fixtures');
