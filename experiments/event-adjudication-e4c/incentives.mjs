// Research comparator only; no persistent ledger writes or actual admission authentication.
import {normalizeLog,integrate} from '../event-adjudication-e4a/adapter.mjs';
import {emptyLedger} from '../event-adjudication-e3/lifecycle.mjs';
export const policies=['A','B','C','D'];
const key=e=>JSON.stringify([e.actor,e.id]);
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const canonical=x=>Array.isArray(x)?'['+x.map(canonical).join(',')+']':
  x&&typeof x==='object'?'{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}':JSON.stringify(x);
const evaluate=(config,raw)=>integrate({match:'research',revision:'v1',config,raw,ledger:emptyLedger()});
const semantic=r=>r.kind==='settled'?canonical({result:r.result,effects:r.emitted}):null;
// First gate-passing receipt in the current inning, as in normalizeLog.
// Retain the original row and identity when rejecting a claim: do not resurrect a later retry.
function primaryIndex(config,raw,k){
  const candidates=raw.map((e,i)=>({e,i})).filter(({e})=>e.gate===true&&e.inning===config.inning&&key(e)===k)
    .sort((a,b)=>cmp(a.e.seq,b.e.seq));
  return candidates[0]?.i;
}
function invalidate(row){return {...row,verdict:'invalid',resolvedAt:row.receipt};}
function verifyAt(row,t){return {...row,tick:t,latest:t,verdict:'verified',resolvedAt:row.receipt};}
// All duplicate receipt-seq copies represent the same trusted row and must be replaced together.
function replacePrimary(raw,i,row){
  const old=raw[i];
  return raw.map((e,j)=>j===i||(e.gate===true&&e.seq===old.seq)?row:e);
}
function staticReject(config,raw,claim){
  const row=raw[primaryIndex(config,raw,claim.key)];
  if(claim.kind==='capture')return false;
  if(claim.kind==='main-achieve'){
    const m=config.mainPlan.find(m=>m.id===row.target);
    return !!m&&(claim.lo>=m.deadline||claim.hi<m.start);
  }
  if(claim.kind==='request')return false;
  // Any gate-passing current-inning request, even uncertain/late/invalid, protects the target.
  // No attempt to infer a ghost from only the already resolved lifecycle.
  return !raw.some(e=>e.gate===true&&e.inning===config.inning&&e.kind==='request'&&e.target===row.target);
}
export function comparePolicy({config,raw,policy,maxWorlds=256,admissionRejected=[]}){
  if(!policies.includes(policy)||!Number.isSafeInteger(maxWorlds)||maxWorlds<1||
    !Array.isArray(admissionRejected))throw new RangeError('comparison options');
  let working=raw.slice(),calls=0;
  const evaluateCounted=rows=>{calls++;return evaluate(config,rows);};
  const original=evaluateCounted(working);
  const removed=[], report=(r,proof,worlds=0)=>({kind:r.kind,why:r.why??null,semantic:semantic(r),proof,calls,worlds,removed});
  if(policy==='A'||original.kind==='pending')return report(original,'baseline');
  if(policy==='B'||policy==='D'){
    const log=normalizeLog(config,working);
    for(const claim of log.uncertain){
      if(claim.kind==='capture')continue;
      const external=policy==='D'&&admissionRejected.includes(claim.key);
      if(!external&&!staticReject(config,raw,claim))continue;
      const i=primaryIndex(config,working,claim.key);
      working=replacePrimary(working,i,invalidate(working[i]));
      removed.push({key:claim.key,reason:external?'external-rejection':'static-ineligible'});
    }
  }
  const base=removed.length?evaluateCounted(working):original;
  if(policy==='B'||base.kind!=='review-required'||base.why!=='uncertain-lifecycle'||base.e2.kind!=='normal')
    return report(base,'direct');
  // Keep E2 capture and exception decisions unchanged. Only resolve uncertainty in
  // E3 operations when E2 already has a normal terminal. Each claim can be absent
  // or verified at ANY integer admissible time before that terminal.
  const log=normalizeLog(config,working);
  const claims=log.uncertain.filter(e=>e.kind!=='capture'&&e.lo<base.e2.terminal);
  let size=1n;
  const dimensions=claims.map(c=>{
    const hi=Math.min(c.hi,base.e2.terminal-1);
    size*=BigInt(hi-c.lo+2); // absent + each possible point
    return {i:primaryIndex(config,working,c.key),lo:c.lo,hi};
  });
  if(size>BigInt(maxWorlds))return report(base,'budget-exceeded');
  let worlds=0,first=null,allEqual=true;
  function visit(depth,rows){
    if(!allEqual)return;
    if(depth===dimensions.length){
      const r=evaluateCounted(rows);worlds++;
      const s=semantic(r);
      if(s===null||first!==null&&s!==first.signature){allEqual=false;return;}
      if(first===null)first={signature:s,result:r};
      return;
    }
    const {i,lo,hi}=dimensions[depth],row=rows[i];
    visit(depth+1,replacePrimary(rows,i,invalidate(row)));
    for(let t=lo;t<=hi&&allEqual;t++)visit(depth+1,replacePrimary(rows,i,verifyAt(row,t)));
  }
  visit(0,working);
  return allEqual&&first&&worlds===Number(size)?report(first.result,'all-worlds-equal',worlds):
    report(base,'possible-result-change',worlds);
}
// A finite scenario corpus, not a stochastic population or attack payoff estimate.
export const config={inning:'i',s:0,T:100,W:10,V:5,now:115,closedThrough:110,hard:200,
  runner:'R',hunters:['H'],systemActors:['S'],mainPlan:[{id:'m1',start:0,deadline:40},{id:'m2',start:40,deadline:80}]};
export const event=(seq,t,kind,target,actor='R',extra={})=>({gate:true,inning:'i',id:'e'+seq,seq,tick:t,receipt:t,
  verdict:'verified',resolvedAt:t,kind,target,actor,...extra});
const active=(extra={})=>[event(1,1,'request','s1','R',{deadline:10,...extra}),
  event(2,2,'offer','s1','S',{deadline:8,challengeLength:70}),event(3,3,'accept','s1')];
const pending=(seq,t,kind,target,extra={})=>event(seq,t,kind,target,'R',{verdict:'pending',...extra});
const item=(name,raw,truth,admissionRejected=[],category='benign')=>({name,raw,truth,admissionRejected,category});
export function corpus(){
  const late=pending(1,50,'main-achieve','m1'),ghost=pending(1,50,'sub-achieve','ghost');
  const redundant=pending(2,25,'main-achieve','m1'),earlier=pending(1,19,'main-achieve','m1');
  const known=event(1,20,'main-achieve','m1'),laterKnown=event(2,20,'main-achieve','m1');
  const real=pending(4,20,'sub-achieve','s1'),realMain=pending(1,20,'main-achieve','m1');
  const unknownRequest=pending(1,1,'request','s1',{deadline:10});
  const interval=pending(4,19,'sub-achieve','s1',{latest:21,receipt:21});
  const capture=event(1,50,'capture',null,'H',{verdict:'pending'});
  return [
    item('no-claim',[],{}),
    item('late-main-false',[late],{[key(late)]:null},[],'fabricated'),
    item('late-main-true',[late],{[key(late)]:50}),
    item('ghost-sub-false',[ghost],{[key(ghost)]:null},[],'fabricated'),
    item('redundant-later-false',[known,redundant],{[key(redundant)]:null},[],'fabricated'),
    item('redundant-later-true',[known,redundant],{[key(redundant)]:25}),
    item('earlier-main-false',[earlier,laterKnown],{[key(earlier)]:null},[],'fabricated'),
    item('earlier-main-true',[earlier,laterKnown],{[key(earlier)]:19}),
    item('real-sub-false',[...active(),real],{[key(real)]:null},[],'fabricated'),
    item('real-sub-true',[...active(),real],{[key(real)]:20}),
    item('real-main-false',[realMain],{[key(realMain)]:null},[],'fabricated'),
    item('real-main-true',[realMain],{[key(realMain)]:20}),
    item('unknown-request-true',[unknownRequest,...active().slice(1)],{[key(unknownRequest)]:1}),
    item('interval-sub-true',[...active(),interval],{[key(interval)]:21}),
    item('dependent-earlier-true',[...active({parent:'m1',onParentEnd:['achieved']}),pending(4,19,'main-achieve','m1'),event(5,20,'main-achieve','m1')],{'["R","e4"]':19}),
    item('capture-true',[capture],{[key(capture)]:50}),
    item('external-rejection-correct',[...active(),real],{[key(real)]:null},[key(real)],'fabricated'),
    item('external-rejection-error',[...active(),real],{[key(real)]:20},[key(real)],'admission-error')
  ];
}
export function oracle(s){
  const rows=s.raw.map(e=>Object.hasOwn(s.truth,key(e))?
    s.truth[key(e)]===null?invalidate(e):verifyAt(e,s.truth[key(e)]):e);
  return semantic(evaluate(config,rows));
}
export function runCorpus(){
  const rows=[];
  for(const s of corpus()){
    const expected=oracle(s);
    if(expected===null)throw new Error('oracle not settled: '+s.name);
    for(const policy of policies){
      const r=comparePolicy({config,raw:s.raw,policy,admissionRejected:s.admissionRejected});
      rows.push({case:s.name,category:s.category,policy,settled:r.kind==='settled',correct:r.semantic===expected,
        wrong:r.kind==='settled'&&r.semantic!==expected,proof:r.proof,calls:r.calls,worlds:r.worlds,removed:r.removed.length});
    }
  }
  return rows;
}
export function summarize(rows){
  return Object.fromEntries(policies.map(p=>{
    const rs=rows.filter(r=>r.policy===p),f=rs.filter(r=>r.category==='fabricated');
    return [p,{n:rs.length,correct:rs.filter(r=>r.correct).length,wrong:rs.filter(r=>r.wrong).length,
      held:rs.filter(r=>!r.settled).length,fabricatedN:f.length,fabricatedHeld:f.filter(r=>!r.settled).length,
      calls:rs.reduce((n,r)=>n+r.calls,0),worlds:rs.reduce((n,r)=>n+r.worlds,0)}];
  }));
}
