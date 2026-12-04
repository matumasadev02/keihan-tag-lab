import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {policies,contexts,channels,worlds,observe,signature,metrics,runStudy} from '../experiments/event-adjudication-e4e/observer.mjs';
test('same public context, private states produce real E4a hold differences',()=>{
  const ws=worlds(),o=ws.map(w=>observe('cap',w,'C'));
  assert.equal(o.filter(x=>x.settled).length,6);assert.equal(o.filter(x=>x.hold).length,2);
  assert.equal(metrics(o,channels,114).classes,1);
  assert.equal(metrics(o).classes,2);
  assert.equal(metrics(o).distinguishablePairs,12);
});
test('payload whitelist alone does not prevent ancillary observer differences',()=>{
  const o=worlds().map(w=>observe('cap',w,'B'));
  assert.equal(metrics(o,['frame'],114).classes,1);
  assert.ok(metrics(o,['response'],114).classes>1);
  assert.ok(metrics(o,['balance'],114).classes>1);
  assert.ok(metrics(o).classes>2);
});
test('fixed barrier prevents prefix leak, readiness still leaks after barrier',()=>{
  for(const c of ['cap','capture']){
    const o=worlds().map(w=>observe(c,w,'C'));
    assert.equal(metrics(o,channels,o[0].barrier-1).classes,1);
    assert.equal(metrics(o).classes,2);
    assert.equal(metrics(o,['notification']).classes,2);
    assert.equal(metrics(o,['transition']).classes,2);
  }
});
test('finite common hold removes modeled distinctions but delays ready worlds',()=>{
  for(const c of contexts){
    const o=worlds().map(w=>observe(c,w,'D'));
    assert.equal(metrics(o).classes,1);
    assert.equal(metrics(o).uniformInfoBits,0);
    assert.equal(o.filter(x=>x.withheld).length,o.filter(x=>x.settled).length);
    assert.ok(o.every(x=>x.release===null));
  }
});
test('public safety stop bypasses masking; context differences not private leakage',()=>{
  for(const p of policies)for(const w of worlds()){
    const o=observe('safety',w,p);
    assert.ok(o.trace.notification.some(x=>x.t===60&&x.type==='safety-stop'));
    assert.ok(o.trace.frame.find(x=>x.releaseTick===60).safetyStop);
    assert.equal(o.settled,false);
    assert.equal(o.release,null);
    const cap=observe('cap',w,p);
    assert.ok(signature(o.trace)!==signature(cap.trace));
  }
});
test('study saved results reproduce, finite partitions obey bounds',()=>{
  const g=runStudy(),expected=JSON.parse(readFileSync(new URL('../experiments/event-adjudication-e4e/results.json',import.meta.url),'utf8'));
  assert.deepEqual(g,expected);assert.equal(g.rows.length,12);
  for(const r of g.rows){
    for(const m of [r.preBarrier,r.full,...Object.values(r.isolated)]){
      assert.equal(m.classSizes.reduce((a,b)=>a+b,0),8);
      assert.equal(m.totalPairs,28);
      assert.ok(m.uniformInfoBits>=0&&m.uniformInfoBits<=3);
      assert.ok(m.distinguishablePairs>=0&&m.distinguishablePairs<=28);
    }
    assert.equal(r.settled+r.hold,8);
  }
});
