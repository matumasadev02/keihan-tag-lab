import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeLog,integrate} from '../experiments/event-adjudication-e4a/adapter.mjs';
import {emptyLedger,correct} from '../experiments/event-adjudication-e3/lifecycle.mjs';
const config={inning:'i1',s:0,T:100,W:5,V:3,now:108,closedThrough:105,hard:200,
  runner:'R',hunters:['H'],systemActors:['S'],mainPlan:[{id:'m1',start:0,deadline:40},{id:'m2',start:40,deadline:80}]};
const e=(seq,t,kind,target,actor='R',extra={})=>({gate:true,inning:'i1',id:'e'+seq,seq,tick:t,receipt:t,
  verdict:'verified',resolvedAt:t,kind,target,actor,...extra});
const request=e(1,1,'request','s1','R',{deadline:10});
const offer=e(2,2,'offer','s1','S',{deadline:8,challengeLength:70});
const accept=e(3,3,'accept','s1');
const done=e(4,20,'sub-achieve','s1');
const main=e(5,21,'main-achieve','m1');
const cap=e(6,55,'capture',null,'H');
const run=(raw=[],c={},ledger=emptyLedger(),revision='v1')=>integrate({match:'M',revision,config:{...config,...c},raw,ledger});
function* perms(xs){if(!xs.length){yield [];return;}for(let i=0;i<xs.length;i++)for(const p of perms(xs.filter((_,j)=>j!==i)))yield [xs[i],...p];}
test('single log to E2/E3/ledger, all 720 input permutations',()=>{
  const xs=[request,offer,accept,done,main,cap], result=run(xs);
  assert.equal(result.kind,'settled');assert.equal(result.result.L,55);
  assert.equal(result.result.sub[0].result.status,'achieved');
  assert.equal(result.result.main[0].result.status,'achieved');
  assert.equal(result.result.main[1].result.status,'expired');
  assert.equal(result.emitted.length,3);
  assert.ok(result.emitted.every(x=>x.payload.kind==='research-end-record'));
  for(const p of perms(xs))assert.deepEqual(run(p),result);
});
test('actor+id cross-kind dedup, different actors not colliding, gate/roles',()=>{
  const xs=[request,{...offer,id:request.id},accept,{...done,id:request.id},
    e(5,21,'sub-interrupt','s1','R'),e(6,22,'capture',null,'H',{gate:false})];
  const result=run(xs);
  assert.equal(result.kind,'settled');assert.equal(result.result.sub[0].result.status,'failed');
  assert.deepEqual(result.audit.map(x=>x.why).sort(),['gate','id-conflict','scope']);
  assert.equal(normalizeLog(config,xs).exact.length,3);
  assert.throws(()=>normalizeLog(config,[request,{...offer,seq:1}]),/seq collision/);
  assert.throws(()=>normalizeLog(config,[request,{...offer,seq:0}]),/receipt\/seq order/);
});
test('retry and old inning do not create effects',()=>{
  const xs=[request,offer,accept,done];
  const copy={...done,seq:5,receipt:21,resolvedAt:21};
  const result=run([...xs,copy,e(6,22,'sub-interrupt','s1','S',{inning:'i0'})]);
  assert.equal(result.kind,'settled');
  assert.equal(result.emitted.filter(x=>x.payload.type==='sub').length,1);
  assert.deepEqual(result.audit.map(x=>x.why).sort(),['old-inning','retry']);
});
test('pending watermark and E2 exceptions never settle',()=>{
  for(const result of [run([],{now:107}),run([],{closedThrough:104}),
    run([],{hard:100}),run([e(1,50,'capture',null,'H',{verdict:'pending'})],{stop:{tick:50,kind:'capture'}})]){
    assert.ok(['pending','review-required'].includes(result.kind));
    assert.deepEqual(result.ledger,emptyLedger());assert.deepEqual(result.emitted,[]);
  }
});
test('late invalid interval and exact verified deadline boundaries',()=>{
  const rejected=e(1,80,'capture',null,'H',{latest:95,receipt:96,verdict:'invalid',resolvedAt:99});
  assert.equal(run([rejected]).result.reason,'cap');
  assert.equal(run([{...rejected,resolvedAt:100}]).kind,'review-required');
  const capture=e(1,90,'capture',null,'H',{receipt:95,resolvedAt:98});
  assert.equal(run([capture]).result.L,90);
  assert.equal(run([{...capture,resolvedAt:99}]).kind,'review-required');
});
test('redundant main evidence with uncertain time may change dependency, block conservatively',()=>{
  const xs=[e(1,19,'main-achieve','m1','R',{verdict:'pending'}),e(2,20,'main-achieve','m1')];
  const result=run(xs);
  assert.equal(result.e2.kind,'normal');assert.equal(result.kind,'review-required');
  assert.equal(result.why,'uncertain-lifecycle');assert.equal(result.emitted.length,0);
  const post=run([e(1,50,'capture',null,'H'),e(2,60,'request','s1','R',{deadline:70,verdict:'pending'})]);
  assert.equal(post.kind,'settled');
});
test('E2 binary and E3 same-issue tick disagreement is review-required, not double counted',()=>{
  const result=run([e(1,40,'main-achieve','m2')]);
  assert.equal(result.e2.kind,'normal');assert.equal(result.why,'main-disagreement');
  assert.equal(result.emitted.length,0);
});
test('same-tick unresolved sub conflict blocks automatic settlement',()=>{
  const result=run([request,offer,accept,done,e(5,20,'abandon','s1')]);
  assert.equal(result.why,'lifecycle-conflict');assert.deepEqual(result.ledger,emptyLedger());
});
test('P3 low-seq request after higher-seq system interruption by phase priority',()=>{
  const xs=[request,offer,accept,e(4,20,'request','s2','R',{deadline:25}),
    e(5,20,'sub-interrupt','s1','S',{cause:'system',attribution:'non-player'})];
  const result=run(xs);
  assert.equal(result.kind,'settled');assert.equal(result.result.sub[0].result.status,'interrupted');
  assert.equal(result.result.sub[1].result.status,'invalid');
  assert.equal(result.result.sub[0].result.attribution,'non-player');
  const denied=run(xs.slice(0,-1).concat({...xs[4],actor:'R'}));
  assert.equal(denied.result.sub.length,1);
});
test('settlement retry, changed result, correction and cross-inning scope',()=>{
  const xs=[request,offer,accept,done,main,cap], a=run(xs);
  const b=run(xs,{},a.ledger);
  assert.equal(b.kind,'settled');assert.deepEqual(b.ledger,a.ledger);assert.deepEqual(b.emitted,[]);
  const changed=run(xs.slice(0,-1),{},a.ledger);
  assert.equal(changed.why,'settlement-conflict');assert.deepEqual(changed.ledger,a.ledger);
  const c=correct(a.ledger,{match:'M',inning:'i1',id:'c1',priorRevision:'v1',reason:'late-proof',evidenceRef:'ref',proposedResult:{kind:'exception'}});
  assert.deepEqual(c.ledger.effects,a.ledger.effects);assert.deepEqual(c.emitted,[]);
  const d=run([], {inning:'i2'},c.ledger);
  assert.equal(d.ledger.settlements.length,2);assert.equal(d.emitted.length,2);
});
test('three-team simultaneous capture keeps set, never generates allocation',()=>{
  const r=run([e(1,50,'capture',null,'H'),e(2,50,'capture',null,'J')],{hunters:['J','H']});
  assert.equal(r.kind,'settled');assert.deepEqual(r.result.captureTeams,['H','J']);
  assert.equal(r.result.score,null);
});
