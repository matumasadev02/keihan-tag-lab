import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {config,event,comparePolicy,corpus,oracle,runCorpus,summarize} from '../experiments/event-adjudication-e4c/incentives.mjs';
const cases=Object.fromEntries(corpus().map(s=>[s.name,s]));
const run=(name,policy,extra={})=>{const s=cases[name];return comparePolicy({config,raw:s.raw,policy,admissionRejected:s.admissionRejected,...extra});};
test('P3 late main and ghost sub: static eligibility avoids fabricated holds',()=>{
  for(const name of ['late-main-false','late-main-true','ghost-sub-false']){
    assert.equal(run(name,'A').kind,'review-required');
    const b=run(name,'B');assert.equal(b.kind,'settled');assert.equal(b.semantic,oracle(cases[name]));
  }
});
test('possible-worlds: redundant later main is irrelevant, earlier or dependent claim may change time',()=>{
  for(const name of ['redundant-later-false','redundant-later-true']){
    const c=run(name,'C');assert.equal(c.proof,'all-worlds-equal');assert.equal(c.worlds,2);
    assert.equal(c.semantic,oracle(cases[name]));
  }
  for(const name of ['earlier-main-true','dependent-earlier-true','real-sub-true','interval-sub-true','unknown-request-true'])
    assert.equal(run(name,'C').kind,'review-required');
});
test('capture and E2 exception are never bypassed by world search',()=>{
  for(const name of ['capture-true','real-main-true'])for(const p of ['A','B','C','D'])
    assert.equal(run(name,p).kind,'review-required');
});
test('trusted admission rejection can help, false rejection can yield wrong settlement',()=>{
  const good=run('external-rejection-correct','D'),bad=run('external-rejection-error','D');
  assert.equal(good.semantic,oracle(cases['external-rejection-correct']));
  assert.equal(bad.kind,'settled');assert.ok(bad.semantic!==oracle(cases['external-rejection-error']));
  assert.equal(run('external-rejection-error','C').kind,'review-required');
});
test('budget exhaustion fails closed; multi-claim worlds and permutations',()=>{
  const xs=[event(1,20,'main-achieve','m1'),event(2,25,'main-achieve','m1','R',{verdict:'pending'}),
    event(3,27,'main-achieve','m1','R',{verdict:'pending'})];
  const r=comparePolicy({config,raw:xs,policy:'C',maxWorlds:4});
  assert.equal(r.proof,'all-worlds-equal');assert.equal(r.worlds,4);
  assert.deepEqual(comparePolicy({config,raw:xs.slice().reverse(),policy:'C',maxWorlds:4}),r);
  const limited=comparePolicy({config,raw:xs,policy:'C',maxWorlds:3});
  assert.equal(limited.proof,'budget-exceeded');assert.equal(limited.kind,'review-required');assert.equal(limited.worlds,0);
});
test('static rejection does not erase potential requests or resurrect same-identity retries',()=>{
  assert.equal(run('unknown-request-true','B').kind,'review-required');
  const g=cases['ghost-sub-false'].raw[0];
  const raw=[g,{...g,seq:2,receipt:51,verdict:'verified',resolvedAt:51}];
  const r=comparePolicy({config,raw,policy:'B'});
  assert.equal(r.kind,'settled');assert.equal(r.removed.length,1);
  const dup=comparePolicy({config,raw:[g,{...g}],policy:'B'});
  assert.equal(dup.kind,'settled');
});
test('all corpus results reproduced, honest oracle correctness and counterexample',()=>{
  const rows=runCorpus(),expected=JSON.parse(readFileSync(new URL('../experiments/event-adjudication-e4c/results.json',import.meta.url),'utf8'));
  assert.deepEqual({rows,summary:summarize(rows)},expected);
  assert.equal(rows.length,72);
  const s=summarize(rows);
  for(const p of ['A','B','C','D'])assert.equal(s[p].correct+s[p].wrong+s[p].held,s[p].n);
  for(const p of ['A','B','C'])assert.equal(s[p].wrong,0);
  assert.equal(s.D.wrong,1);
});
