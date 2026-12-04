import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {design,inning,simulate,runGrid} from '../experiments/event-adjudication-e4d/budget.mjs';
const C={B:500,T:100,h0:10,W:5,V:3,fixedReserve:10,buffer:10,mode:'receipt-freeze',reservation:'full'};
const scenario={pattern:[100,100],latency:0,validation:0};
test('exact pair reservation boundary; one second short is not started',()=>{
  const c={...C,B:256};
  const a=simulate(c,scenario);
  assert.equal(a.kind,'normal');assert.equal(a.completedPairs,1);assert.equal(a.wallEnd,236);assert.equal(a.unspent,0);
  assert.equal(simulate({...c,B:255},scenario).kind,'not-started');
});
test('physical stop at receipt and earlier adjudicated capture consume different time',()=>{
  const a=inning(C,{now:0,L:40,latency:4,validation:2,number:1});
  assert.equal(a.kind,'normal');assert.equal(a.L,40);assert.equal(a.terminal,50);assert.equal(a.physicalStop,54);
  assert.equal(a.wallEnd,62);assert.equal(a.postStop,8);assert.equal(a.postTerminal,12);
  const b=inning({...C,mode:'cap-close'},{now:0,L:40,latency:4,validation:2,number:1});
  assert.equal(b.L,40);assert.equal(b.wallEnd,118);assert.equal(b.postTerminal,68);
});
test('late capture is wrong normal without stop, but late receipt freeze is exceptional',()=>{
  const x={now:0,L:40,latency:6,validation:0,number:1};
  const a=inning({...C,mode:'cap-close'},x);
  assert.equal(a.correct,false);assert.equal(a.L,100);assert.equal(a.postTerminal,8);
  const b=inning(C,x);assert.equal(b.kind,'incomplete');assert.equal(b.why,'e2-exception');
});
test('omit wait under-reserves a pair, hard cutoff prevents overrun and no role50 score',()=>{
  const z=simulate({...C,B:240,reservation:'omit-wait'},scenario);
  assert.equal(z.kind,'exception');assert.equal(z.startedPairs,1);assert.equal(z.completedPairs,0);
  assert.equal(z.wallEnd,220);assert.equal(z.score,null);assert.equal(z.innings[0].kind,'normal');
  assert.equal(z.innings[1].kind,'incomplete');
});
test('early stops release budget only from wall clock and allow complete extra pairs',()=>{
  const pattern={pattern:[40,40],latency:4,validation:2};
  const near=simulate(C,pattern);
  assert.equal(near.completedPairs,2);assert.equal(near.unspent,232);
  const a=simulate({...C,B:600},pattern);
  assert.equal(a.completedPairs,3);assert.equal(a.extraCompleted,2);assert.equal(a.wallEnd,372);
  assert.equal(a.score.winner,'draw');
  const b=simulate({...C,B:600,mode:'cap-close'},pattern);
  assert.equal(b.completedPairs,2);assert.equal(b.wallEnd,472);
});
test('grid recomputation and reserve invariants',()=>{
  const g=runGrid();
  assert.deepEqual(g,JSON.parse(readFileSync(new URL('../experiments/event-adjudication-e4d/results.json',import.meta.url),'utf8')));
  assert.equal(g.rows.length,108);
  for(const r of g.rows){
    assert.equal(r.n,10);assert.equal(r.normal+r.exception+r.notStarted,r.n);
    assert.equal(r.completedPairs+r.incompletePairs,r.startedPairs);
    assert.equal(r.hardOverrun,0);assert.ok(r.wallSum<=r.n*(r.B-design.fixedReserve-design.buffer));
  }
});
