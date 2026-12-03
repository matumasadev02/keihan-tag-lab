import test from 'node:test';
import assert from 'node:assert/strict';
import {replayLifecycle,emptyLedger,settle,correct,publicFrame} from '../experiments/event-adjudication-e3/lifecycle.mjs';
const C={inning:'i1',start:0,terminal:100,reason:'cap',mainPlan:[{id:'m1',start:0,deadline:40},{id:'m2',start:40,deadline:80}]};
const e=(seq,t,kind,target='s1',extra={})=>({inning:'i1',id:'e'+seq,seq,t,kind,target,...extra});
const req=(extra={})=>e(1,1,'request','s1',{deadline:10,...extra});
const offer=(extra={})=>e(2,2,'offer','s1',{deadline:8,challengeLength:70,...extra});
const accept=()=>e(3,3,'accept');
const active=(extra={})=>[req(extra),offer(),accept()];
const run=(events=[],c={})=>replayLifecycle({...C,...c},events);
const status=(r,id='s1')=>r.sub.find(x=>x.id===id)?.result?.status;
function* perms(xs){if(!xs.length){yield [];return;}for(let i=0;i<xs.length;i++)for(const p of perms(xs.filter((_,j)=>j!==i)))yield [xs[i],...p];}
test('E12 independent survives main generation; dependent expires only on configured reason',()=>{
  const parent=e(4,20,'main-achieve','m1');
  const achieve=e(5,45,'sub-achieve');
  assert.equal(status(run([...active(),parent,achieve])),'achieved');
  const dependent=run([...active({parent:'m1',onParentEnd:['achieved']}),parent,achieve]);
  assert.equal(status(dependent),'expired');
  assert.equal(dependent.sub[0].parent,'m1');
  assert.equal(status(run([...active({parent:'m1',onParentEnd:['failed']}),parent,achieve])),'achieved');
  assert.equal(status(run([...active({parent:'m1',onParentEnd:['failed']}),achieve])),'expired');
});
test('E12 parent-end wins same-tick achievement, old main before next issue',()=>{
  const r=run([...active({parent:'m1',onParentEnd:['achieved']}),e(4,20,'main-achieve','m1'),e(5,20,'sub-achieve')]);
  assert.equal(status(r),'expired');
  const b=run([e(1,40,'main-achieve','m1'),e(2,40,'main-achieve','m2')]);
  assert.deepEqual(b.main.map(m=>m.result.status),['failed','failed']);
  assert.throws(()=>run([],{mainPlan:[{id:'a',start:0,deadline:40},{id:'b',start:39,deadline:50}]}),/main plan/);
});
test('E13 deadline half-open and accept/reject by receipt sequence',()=>{
  assert.equal(status(run([req(),offer(),e(3,8,'accept')])),'offer-expired');
  const xs=[req(),offer(),e(3,4,'accept'),e(4,4,'reject')];
  const expected=run(xs);
  for(const p of perms(xs))assert.deepEqual(run(p),expected);
  assert.equal(status(expected),'failed');
  assert.equal(status(run([req(),offer(),e(3,4,'reject'),e(4,4,'accept')])),'rejected');
});
test('E14 one slot across phases; invalid generation releases it once; retry and old generation',()=>{
  const fail=e(3,4,'generation-failed','s1');
  const r=run([req(),e(2,2,'request','s2',{deadline:9}),fail,{...fail,seq:4},
    e(5,5,'request','s2',{deadline:9}),e(6,6,'offer','s1',{deadline:8,challengeLength:10})]);
  assert.equal(status(r),'invalid');assert.equal(r.sub[0].result.attribution,'non-player');
  assert.equal(status(r,'s2'),'invalid');assert.equal(r.held,null);
  assert.equal(r.effects.filter(x=>x.type==='sub'&&x.entity==='s1').length,1);
  assert.ok(r.audit.some(x=>x.why==='retry'));
  assert.ok(r.audit.some(x=>x.why==='sub-not-eligible'));
  assert.equal(status(run([req(),offer(),e(3,4,'sub-interrupt','s1',{attribution:'non-player',cause:'system'})])),'interrupted');
});
test('E14 generation expiry releases before same-tick new request, no silent ID reuse',()=>{
  const r=run([req(),e(2,10,'request','s2',{deadline:12}),e(3,12,'request','s1',{deadline:15})]);
  assert.equal(status(r),'invalid');assert.equal(status(r,'s2'),'invalid');assert.equal(r.sub.length,2);
  assert.equal(r.effects.filter(x=>x.type==='sub').length,2);
});
test('E15 achieve vs abandon same tick unresolved; distinct ticks follow first terminal',()=>{
  const xs=[...active(),e(4,20,'sub-achieve'),e(5,20,'abandon')];
  const expected=run(xs);
  for(const p of perms(xs))assert.deepEqual(run(p),expected);
  assert.equal(status(expected),'unresolved');
  assert.equal(status(run([...active(),e(4,19,'sub-achieve'),e(5,20,'abandon')])),'achieved');
  assert.equal(status(run([...active(),e(4,19,'abandon'),e(5,20,'sub-achieve')])),'abandoned');
});
test('terminal preempts same-tick operation, cap deadline vs capture vs exception',()=>{
  const xs=[req(),offer({challengeLength:37}),accept(),e(4,40,'sub-achieve')];
  for(const [reason,want] of [['cap','failed'],['capture','expired'],['exception','interrupted']]){
    const result=run(xs,{terminal:40,reason});
    assert.equal(status(result),want);assert.equal(result.main[1].phase,'not-issued');
    assert.equal(result.held,null);assert.equal(result.sub[0].result.attribution,'undetermined');
  }
  assert.equal(status(run([...active(),e(4,20,'sub-achieve')],{terminal:40,reason:'exception'})),'achieved');
});
test('E21 identical settlement retry emits no duplicate; conflicting settlement rejected',()=>{
  const input={match:'M',inning:'I',revision:'v1',result:{kind:'normal',L:50},effects:[{id:'score',payload:{n:1}},{id:'role',payload:{next:'B'}}]};
  const a=settle(emptyLedger(),input);
  assert.equal(a.emitted.length,2);
  const b=settle(a.ledger,{...input,effects:input.effects.slice().reverse()});
  assert.deepEqual(b.ledger,a.ledger);assert.equal(b.emitted.length,0);
  assert.throws(()=>settle(a.ledger,{...input,revision:'v2'}),/settlement conflict/);
  assert.throws(()=>settle(emptyLedger(),{...input,result:{kind:'pending'}}),/not final/);
  assert.throws(()=>settle(emptyLedger(),{...input,effects:[input.effects[0],input.effects[0]]}),/duplicate effect/);
  assert.equal(settle(a.ledger,{...input,inning:'I2'}).emitted.length,2);
});
test('E21 correction is append-only, idempotent, no gameplay rollback',()=>{
  const a=settle(emptyLedger(),{match:'M',inning:'I',revision:'v1',result:{kind:'normal',L:50},effects:[{id:'score',payload:1}]});
  const input={match:'M',inning:'I',id:'c1',priorRevision:'v1',reason:'late-proof',evidenceRef:'evidence-1',proposedResult:{kind:'exception'}};
  const b=correct(a.ledger,input);
  assert.deepEqual(b.ledger.settlements,a.ledger.settlements);assert.deepEqual(b.ledger.effects,a.ledger.effects);
  assert.equal(b.ledger.corrections[0].status,'review-required');assert.equal(b.emitted.length,0);
  assert.deepEqual(correct(b.ledger,input).ledger,b.ledger);
  assert.throws(()=>correct(b.ledger,{...input,reason:'changed'}),/correction conflict/);
  assert.throws(()=>correct(b.ledger,{...input,priorRevision:'v2'}),/unknown original/);
});
test('E25 public projection ignores private records and whitelists main fields at fixed slots',()=>{
  const secretCases=[run(),run(active()),run([...active(),e(4,20,'sub-achieve'),e(5,20,'abandon')]),run([req(),e(2,3,'generation-failed')])];
  const views=secretCases.map(privateState=>[10,20,30].map(releaseTick=>publicFrame({
    inning:'i1',releaseTick,publicMain:{id:'m1',kind:'visit',condition:'station-set',deadline:40,secretTarget:privateState},
    publicPhase:'active',safetyStop:false,privateState,privateError:'secret'})));
  for(const v of views)assert.deepEqual(v,views[0]);
  assert.deepEqual(Object.keys(views[0][0].main).sort(),['condition','deadline','id','kind']);
  assert.equal(publicFrame({inning:'i1',releaseTick:30,publicMain:null,publicPhase:'stopped',safetyStop:true}).safetyStop,true);
});

test('P2-1: authenticated interrupt precedes same-tick player actions in all receipt orders',()=>{
  const kinds=['sub-interrupt','sub-achieve','abandon'];
  const want={status:'interrupted',t:20,cause:'system',attribution:'non-player'};
  for(const order of perms(kinds)){
    const xs=[...active(),...order.map((k,i)=>e(4+i,20,k,'s1',k==='sub-interrupt'?{cause:'system',attribution:'non-player'}:{}))];
    const result=run(xs);
    assert.deepEqual(result.sub[0].result,want);
    assert.equal(result.effects.filter(x=>x.type==='sub').length,1);
    assert.equal(result.held,null);
    for(const p of perms(xs))assert.deepEqual(run(p),result);
  }
  for(const kind of ['sub-achieve','abandon']){
    for(const order of [[kind,'sub-interrupt'],['sub-interrupt',kind]]){
      const r=run([...active(),...order.map((k,i)=>e(4+i,20,k,'s1',{cause:'system',attribution:'non-player'}))]);
      assert.deepEqual(r.sub[0].result,want);
    }
  }
});
test('P2-1: interrupt precedence in generating and presented phases, target and seq guards',()=>{
  for(const player of ['accept','reject']){
    for(const order of [[player,'sub-interrupt'],['sub-interrupt',player]]){
      const r=run([req(),offer(),...order.map((k,i)=>e(3+i,4,k))]);
      assert.equal(status(r),'interrupted');
    }
  }
  const generation=run([req(),offer(),e(3,2,'sub-interrupt')]);
  assert.equal(status(generation),'interrupted');
  const different=run([...active(),e(4,20,'sub-interrupt','other'),e(5,20,'sub-achieve')]);
  assert.equal(status(different),'achieved');
  const conflict=run([...active(),e(5,20,'sub-interrupt','s1',{cause:'second'}),
    e(4,20,'sub-interrupt','s1',{cause:'first',attribution:'non-player'})]);
  assert.equal(conflict.sub[0].result.cause,'first');
  assert.equal(conflict.effects.filter(x=>x.type==='sub').length,1);
  // Interrupt is not retargeted to a request made at the same tick.
  const newSlot=run([...active(),e(4,20,'sub-interrupt'),e(5,20,'request','s2',{deadline:25}),e(6,20,'sub-interrupt','s2')]);
  assert.equal(status(newSlot),'interrupted');assert.equal(status(newSlot,'s2'),'invalid');
});
test('P2-1: natural deadline, dependency and inning terminal remain above interrupt',()=>{
  const interrupt=(t)=>e(5,t,'sub-interrupt','s1',{cause:'system',attribution:'non-player'});
  assert.equal(status(run([req(),interrupt(10)])),'invalid');
  assert.equal(status(run([...active({parent:'m1',onParentEnd:['achieved']}),e(4,20,'main-achieve','m1'),interrupt(20)])),'expired');
  for(const [reason,want] of [['cap','failed'],['capture','expired'],['exception','interrupted']]){
    const r=run([req(),offer({challengeLength:37}),accept(),interrupt(40)],{terminal:40,reason});
    assert.equal(status(r),want);assert.equal(r.sub[0].result.cause,'inning-terminal');
  }
});
test('P2-2: generating deadline at cap has same non-player attribution as natural timeout',()=>{
  const natural=run([req({deadline:10})]).sub[0].result;
  const atCap=run([req({deadline:10})],{terminal:10,reason:'cap'}).sub[0].result;
  assert.equal(natural.status,'invalid');assert.equal(natural.attribution,'non-player');
  assert.deepEqual(atCap,{status:'invalid',t:10,cause:'inning-terminal',attribution:'non-player'});
  for(const [reason,want] of [['capture','expired'],['exception','interrupted']]){
    const r=run([req({deadline:10})],{terminal:10,reason}).sub[0].result;
    assert.equal(r.status,want);assert.equal(r.attribution,'undetermined');
  }
  const before=run([req({deadline:11})],{terminal:10,reason:'cap'}).sub[0].result;
  assert.equal(before.status,'expired');assert.equal(before.attribution,'undetermined');
  const presented=run([req(),offer()],{terminal:8,reason:'cap'}).sub[0].result;
  assert.equal(presented.status,'offer-expired');assert.equal(presented.attribution,'undetermined');
});
