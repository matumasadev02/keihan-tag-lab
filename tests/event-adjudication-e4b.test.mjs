import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {normalizeLog} from '../experiments/event-adjudication-e4a/adapter.mjs';
import {design,columns,trial,runGrid,summarize} from '../experiments/event-adjudication-e4b/sensitivity.mjs';
const config={inning:'i',s:0,T:100,W:5,V:3,now:108,hard:200,runner:'R',hunters:['H'],systemActors:['S'],mainPlan:[]};
test('P3 standalone normalizeLog validates authenticated stop shape and time',()=>{
  for(const stop of [{tick:-1,kind:'capture'},{tick:1.5,kind:'capture'},{tick:109,kind:'safety'},{tick:50,kind:'unknown'},{}])
    assert.throws(()=>normalizeLog({...config,stop},[]),/tick|stop/);
  assert.throws(()=>normalizeLog({...config,s:10,stop:{tick:9,kind:'capture'}},[]),/stop/);
  assert.deepEqual(normalizeLog({...config,stop:{tick:50,kind:'capture'}},[]).exact,[]);
});
test('known zero latency, coarse quantization and inclusive receipt deadline',()=>{
  const base={tickMs:100,Wsec:5,Vsec:5,kind:'capture',position:'edge',latencyMs:0,validationMs:0};
  assert.equal(trial(base).correctOutcome,1);
  assert.equal(trial({...base,tickMs:1000}).captureTimeAbsErrorMsSum,900);
  assert.equal(trial({...base,latencyMs:5000}).correctOutcome,1);
  const late=trial({...base,latencyMs:5001});
  assert.equal(late.lateOrMissing,1);assert.equal(late.settledWrongOutcome,1);
  assert.equal(trial({...base,latencyMs:5000,validationMs:5000}).correctOutcome,1);
  const over=trial({...base,latencyMs:5000,validationMs:5001});
  assert.equal(over.verificationOverrun,1);assert.equal(over.reviewRequired,1);
});
test('no authenticated freeze: actual settlement time is cap + W + V, not event + W + V',()=>{
  const a=trial({tickMs:100,Wsec:10,Vsec:5,kind:'capture',position:'mid',latencyMs:100,validationMs:200});
  assert.equal(a.settledAfterTerminalMsSum,65000);
});
test('reproduce entire grid and integer accounting',()=>{
  const grid=runGrid();
  const expected=JSON.parse(readFileSync(new URL('../experiments/event-adjudication-e4b/results.json',import.meta.url),'utf8'));
  assert.deepEqual(grid,expected);
  assert.equal(grid.rows.length,720);
  let total=0;
  const ix=Object.fromEntries(columns.map((k,i)=>[k,i]));
  for(const r of grid.rows){
    assert.equal(r[ix.n],50);total+=r[ix.n];
    assert.equal(r[ix.settled]+r[ix.reviewRequired]+r[ix.pending],r[ix.n]);
    assert.equal(r[ix.correctOutcome]+r[ix.settledWrongOutcome],r[ix.settled]);
    assert.equal(r[ix.lateOrMissing]+r[ix.verificationOverrun]+r[ix.correctOutcome],r[ix.n]);
    assert.equal(r[ix.pending],0);
    assert.ok(r[ix.captureTimeAbsErrorMsSum]>=0);
  }
  assert.equal(total,36000);
  for(const tickMs of design.tickMs)for(const Wsec of design.Wsec)for(const Vsec of design.Vsec){
    const s=summarize(grid,{tickMs,Wsec,Vsec});
    for(const v of Object.values(s))assert.equal(v.n,300);
  }
});
