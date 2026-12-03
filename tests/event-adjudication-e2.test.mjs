import test from 'node:test';
import assert from 'node:assert/strict';
import {adjudicate,baseScore,comparePairs,canReservePair,remaining} from '../experiments/event-adjudication-e2/reducer.mjs';
const C={s:0,T:100,W:5,V:3,now:108,closedThrough:105,hard:200,inning:'i1',hunters:['H']};
const e=(tick,receipt=tick,extra={})=>({gate:true,id:'e',actor:'H',inning:'i1',kind:'capture',tick,receipt,seq:1,verdict:'verified',resolvedAt:receipt,...extra});
const run=(events=[],c={})=>adjudicate({...C,...c},events);
const m=(id,start,deadline,type='main')=>({id,start,deadline,type});
const a=(tick,target='m',extra={})=>e(tick,tick,{id:'a',actor:'R',kind:'achieve',target,seq:2,...extra});
function* perms(xs) {if(!xs.length){yield [];return;} for(let i=0;i<xs.length;i++)for(const ys of perms(xs.filter((_,j)=>j!==i)))yield [xs[i],...ys];}
test('E01 E02 E03: half-open cap and inclusive receipt deadline',()=>{
  assert.deepEqual(run([e(99,103)]).score,{runner:{n:'99',d:'100'},hunter:{n:'1',d:'100'}});
  assert.equal(run([e(100)]).reason,'cap');
  assert.equal(run([e(99,104)]).L,99);
  assert.equal(run([e(99,105)]).reason,'cap');
});
test('E04 E05: bounded wait and ambiguous evidence',()=>{
  assert.equal(run([e(99,104,{verdict:'pending'})],{now:107}).kind,'pending');
  assert.equal(run([e(99,104,{verdict:'pending'})]).cause,'unresolved-evidence');
  assert.equal(run([e(99,101,{latest:101})]).kind,'exception');
  assert.equal(run([e(98,100,{resolvedAt:107})]).kind,'exception');
  assert.equal(run([e(98,100,{resolvedAt:106})]).reason,'capture');
  assert.equal(run([e(99,104,{verdict:'invalid',resolvedAt:107})]).reason,'cap');
});
test('E06 E07: deterministic duplicates, id collision, generation and receipt order',()=>{
  const xs=[e(60),e(60,61,{seq:2}),e(60,62,{id:'other',seq:3}),e(20,63,{seq:4}),e(2,2,{id:'old',seq:5,inning:'i0'})];
  const expected=run(xs);
  for(const p of perms(xs)) assert.deepEqual(run(p),expected);
  assert.equal(expected.L,60);assert.deepEqual(expected.captureTeams,['H']);
  assert.deepEqual(expected.audit.map(x=>x.reason).sort(),['id-conflict','old-inning','retry']);
  assert.throws(()=>run([e(10),e(11)]),/conflicting/);
});
test('E08 E09 E10: mission deadlines and terminal precedence',()=>{
  const missions=[m('m',0,40),m('next',40,80)];
  assert.deepEqual(run([a(39)],{missions}).missionResults.map(x=>x.status),['achieved','failed']);
  assert.equal(run([a(40)],{missions}).missionResults[0].status,'failed');
  assert.deepEqual(run([e(40),a(39)],{missions}).missionResults.map(x=>x.status),['achieved','not-issued']);
  assert.deepEqual(run([e(40),a(40)],{missions}).missionResults.map(x=>x.status),['expired','not-issued']);
  assert.equal(run([],{missions:[m('m',0,100)]}).missionResults[0].status,'failed');
});
test('E11 E24: safety and hard deadline trump simultaneous events',()=>{
  const missions=[m('m',0,40)];
  const result=run([e(40),a(40)],{missions,stop:{tick:40,kind:'safety'}});
  assert.equal(result.kind,'exception');assert.equal(result.cause,'safety');
  assert.deepEqual(result.missionResults,[{id:'m',status:'interrupted',attribution:'undetermined'}]);
  assert.equal(run([e(39)],{stop:{tick:40,kind:'safety'}}).reason,'capture');
  assert.equal(run([],{hard:100}).cause,'hard-deadline');
  assert.equal(run([e(40)],{hard:40,missions}).missionResults[0].status,'interrupted');
});
test('E16: simultaneous capture set not ordered by ID',()=>{
  const xs=[e(60),e(60,62,{actor:'J',id:'z',seq:3})];
  const c={hunters:['J','H']};
  assert.deepEqual(run(xs,c),run(xs.reverse(),c));
  assert.deepEqual(run(xs,c).captureTeams,['H','J']);
  assert.equal(run(xs,c).score,null);
});
test('E17 E19: exact rational score and incomplete pairs',()=>{
  assert.equal(comparePairs([[{kind:'normal',L:1,T:3},{kind:'normal',L:2,T:6}]]).winner,'draw');
  assert.equal(comparePairs([[{kind:'normal',L:1,T:3},{kind:'normal',L:333,T:1000}]]).winner,'A');
  assert.throws(()=>comparePairs([[{kind:'normal',L:1,T:3}]]),/incomplete/);
  assert.throws(()=>comparePairs([[{kind:'normal',L:1,T:3},{kind:'exception'}]]),/exception/);
  assert.throws(()=>comparePairs([]),/no completed/);
  assert.deepEqual(baseScore(0,100),{runner:{n:'0',d:'1'},hunter:{n:'1',d:'1'}});
});
test('E18 E20: worst-case wait reserved, remaining uses wall clock',()=>{
  const c={T:100,h0:10,W:5,V:3};
  assert.equal(canReservePair({...c,R:236}),true);
  assert.equal(canReservePair({...c,R:235}),false);
  assert.equal(remaining({now:110,hard:400,fixedReserve:20,buffer:10}),260);
  assert.equal(remaining({now:390,hard:400,fixedReserve:20,buffer:10}),0);
  assert.equal(canReservePair({R:Number.MAX_SAFE_INTEGER,T:Number.MAX_SAFE_INTEGER,h0:0,W:0,V:0}),false);
});
test('E22: incomplete watermark is not final',()=>{
  assert.equal(run([],{closedThrough:104}).kind,'pending');
  assert.throws(()=>run([],{closedThrough:109}),/config/);
});
test('E23 + review A: invalid freeze blocks subsequent competition',()=>{
  const c={hunters:['H','J'],stop:{tick:50,kind:'capture'}};
  const xs=[e(50,50,{verdict:'invalid'}),e(52,52,{actor:'J',seq:2})];
  assert.equal(run(xs,c).cause,'invalid-freeze');
  assert.equal(run([e(50,52)],c).reason,'capture');
  assert.equal(run([e(49,53)],c).L,49);
  assert.equal(run([e(52)],c).kind,'exception');
});
test('review B: future and prestart are rejected without clamping',()=>{
  const xs=[e(30,29),e(9,9,{id:'pre',seq:2})];
  const result=run(xs,{s:10,T:90});
  assert.equal(result.reason,'cap');
  assert.deepEqual(result.audit.map(x=>x.reason).sort(),['before-start','future']);
});
test('P3: unauthenticated claim does not trigger settlement exception',()=>{
  assert.equal(run([e(99,104,{gate:false,verdict:'pending'})]).reason,'cap');
});

test('P2-1: unresolved capture at a freeze tick can change the result',()=>{
  const c={stop:{tick:50,kind:'capture'}};
  assert.equal(run([e(50,50,{verdict:'pending'})],c).cause,'unresolved-evidence');
  assert.equal(run([e(50,52,{latest:51})],c).cause,'unresolved-evidence');
  assert.equal(run([e(50,50,{verdict:'invalid'})],c).cause,'invalid-freeze');
  assert.equal(run([e(50)],c).reason,'capture');
  assert.equal(run([e(51,51,{verdict:'pending'})],c).cause,'invalid-freeze');
  assert.equal(run([e(50,50,{verdict:'pending'})],{...c,hard:50}).cause,'hard-deadline');
  assert.equal(run([e(50,50,{verdict:'pending'})],{stop:{tick:50,kind:'safety'}}).cause,'safety');
  assert.equal(run([e(100,100,{verdict:'pending'})],{stop:{tick:100,kind:'capture'}}).reason,'cap');
});
test('P2-2: interval rejection uses earliest admissible tick, inclusive deadline',()=>{
  // [80,95] intersects receipt window [91,96]; deadline is 91+5+3=99.
  const claim=(resolvedAt)=>e(80,96,{latest:95,verdict:'invalid',resolvedAt});
  for(const t of [96,99]) {
    const result=run([claim(t)]);
    assert.equal(result.reason,'cap');
    assert.equal(result.audit[0].reason,'invalid');
  }
  assert.equal(run([claim(100)]).cause,'unresolved-evidence');
  // Non-clipped lower bound is preserved; verified interval never becomes a point.
  assert.equal(run([e(93,96,{latest:95,verdict:'invalid',resolvedAt:101})]).reason,'cap');
  assert.equal(run([e(93,96,{latest:95,verdict:'invalid',resolvedAt:102})]).cause,'unresolved-evidence');
  assert.equal(run([e(80,96,{latest:95})]).cause,'unresolved-evidence');
  // Exact evidence retains the previous t_e+W+V deadline.
  assert.equal(run([e(90,93,{verdict:'invalid',resolvedAt:98})]).reason,'cap');
  assert.equal(run([e(90,93,{verdict:'invalid',resolvedAt:99})]).cause,'unresolved-evidence');
});
test('P2-3: redundant uncertain achievements do not erase proven completion',()=>{
  const c={missions:[m('m',0,40),m('other',40,80)]};
  const proven=a(20,'m',{id:'a1',seq:2});
  const redundant=a(25,'m',{id:'a2',seq:3,verdict:'pending'});
  const earlier=a(19,'m',{id:'a0',seq:4,verdict:'pending'});
  const other=a(45,'other',{id:'a3',seq:5,verdict:'pending'});
  const xs=[proven,redundant,earlier];
  for(const p of perms(xs)) {
    const result=run(p,c);
    assert.equal(result.reason,'cap');
    assert.equal(result.missionResults.find(x=>x.id==='m').status,'achieved');
  }
  assert.equal(run([redundant],c).cause,'unresolved-evidence');
  const distinct=run([...xs,other],c);
  assert.equal(distinct.cause,'unresolved-evidence');
  assert.equal(distinct.missionResults.find(x=>x.id==='m').status,'achieved');
  assert.equal(distinct.missionResults.find(x=>x.id==='other').status,'unresolved');
  // A verified claim after the effective terminal cannot make an earlier claim redundant.
  const captured=run([e(22),a(25,'m',{id:'a4',seq:6}),earlier],c);
  assert.equal(captured.cause,'unresolved-evidence');
  assert.equal(captured.missionResults.find(x=>x.id==='m').status,'unresolved');
});
