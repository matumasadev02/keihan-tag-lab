// Research-only integer-second wall-clock budget model; no production scheduling.
import {canReservePair,remaining,comparePairs} from '../event-adjudication-e2/reducer.mjs';
import {integrate} from '../event-adjudication-e4a/adapter.mjs';
import {emptyLedger} from '../event-adjudication-e3/lifecycle.mjs';
const int=x=>{if(!Number.isSafeInteger(x)||x<0)throw new RangeError('integer seconds');return x;};
const add=(...a)=>int(a.reduce((x,y)=>x+y,0));
export const design={budgets:[18000,23400,28800],T:7200,h0:600,fixedReserve:600,buffer:300,
  windows:[[10,5],[30,15],[60,30]],modes:['cap-close','receipt-freeze'],
  reservation:['full','omit-wait'],
  patterns:[[1800,1800],[1800,3600],[3600,3600],[5400,7200],[7200,7200]],
  profiles:{stable:[[1,1],[2,5]],congested:[[5,5],[20,20]],outage:[[35,5],[90,20]]}};
const validate=(c)=>{
  for(const k of ['B','T','h0','W','V','fixedReserve','buffer'])int(c[k]);
  if(!c.T||!['cap-close','receipt-freeze'].includes(c.mode)||
     !['full','omit-wait'].includes(c.reservation)||c.fixedReserve+c.buffer>c.B)throw new RangeError('config');
  return c.B-c.fixedReserve-c.buffer;
};
// True capture L<T, or no capture L=T. Authenticated stop at receipt is a
// hypothetical external control; it does not make a delayed claim valid.
export function inning(c,{now,L,latency,validation,number}){
  const cut=validate(c);for(const n of [now,L,latency,validation,number])int(n);
  if(now>cut||L>c.T)throw new RangeError('inning');
  const start=add(now,c.h0);
  if(start>=cut)return {kind:'incomplete',why:'preparation-cutoff',wallEnd:cut};
  const cap=add(start,c.T),trueTick=add(start,L),receipt=add(trueTick,latency),resolvedAt=add(receipt,validation);
  const physical=c.mode==='receipt-freeze'&&L<c.T&&receipt<cap&&receipt<cut?
    {tick:receipt,kind:'capture'}:null;
  const bound=Math.min(cap,cut,physical?.tick??cap);
  const evaluation=Math.min(cut,add(bound,c.W,c.V));
  const closedThrough=Math.min(evaluation,add(bound,c.W));
  const iid='i'+number;
  const raw=L<c.T&&receipt<=evaluation?[{gate:true,actor:'H',id:'capture',inning:iid,kind:'capture',
    target:null,tick:trueTick,receipt,seq:1,verdict:resolvedAt<=evaluation?'verified':'pending',
    ...(resolvedAt<=evaluation?{resolvedAt}:{})}]:[];
  const res=integrate({match:'budget',revision:'v1',config:{inning:iid,s:start,T:c.T,W:c.W,V:c.V,
    now:evaluation,closedThrough,hard:cut,stop:physical,runner:'R',hunters:['H'],systemActors:['S'],mainPlan:[]},raw,ledger:emptyLedger()});
  if(res.kind!=='settled')return {kind:'incomplete',why:res.why,wallEnd:evaluation,physicalStop:bound};
  const correct=res.result.L===L&&(L<c.T?res.result.reason==='capture':res.result.reason==='cap');
  return {kind:'normal',L:res.result.L,T:c.T,correct,wallEnd:evaluation,physicalStop:bound,
    terminal:res.result.terminal,postStop:evaluation-bound,postTerminal:evaluation-res.result.terminal};
}
// Always start whole pairs. Omit-wait intentionally under-reserves; hard cutoff
// ends the experiment rather than allowing overrun.
export function simulate(c,{pattern,latency,validation}){
  const cut=validate(c);
  if(!Array.isArray(pattern)||pattern.length!==2)throw new RangeError('pattern');
  for(const n of [...pattern,latency,validation])int(n);
  if(pattern.some(n=>n>c.T))throw new RangeError('pattern');
  const reserve=now=>canReservePair({R:remaining({now,hard:c.B,fixedReserve:c.fixedReserve,buffer:c.buffer}),
    T:c.T,h0:c.h0,W:c.reservation==='full'?c.W:0,V:c.reservation==='full'?c.V:0});
  let now=0,startedPairs=0,reason='no-budget',incomplete=null;
  const pairs=[],innings=[];
  if(c.h0+c.W+c.V===0&&pattern.every(n=>n===0))throw new RangeError('zero progress');
  while(reserve(now)){
    startedPairs++;
    const pair=[];
    for(const L of pattern){
      const one=inning(c,{now,L,latency,validation,number:innings.length+1});
      if(one.wallEnd<now||one.wallEnd>cut)throw new Error('wall invariant');
      now=one.wallEnd;innings.push(one);
      if(one.kind!=='normal'){incomplete=one.why;break;}
      pair.push(one);
    }
    if(pair.length!==2){reason='exception';break;}
    pairs.push(pair);
    if(now>=cut)break;
  }
  const kind=reason==='exception'?'exception':pairs.length?'normal':'not-started';
  return {kind,reason,startedPairs,completedPairs:pairs.length,extraCompleted:Math.max(0,pairs.length-1),
    wallEnd:now,cut,unspent:cut-now,incomplete,
    score:kind==='normal'?comparePairs(pairs):null,innings};
}
export function runGrid(){
  const rows=[];
  for(const B of design.budgets)for(const [W,V] of design.windows)
    for(const mode of design.modes)for(const reservation of design.reservation)
      for(const [profile,delays] of Object.entries(design.profiles)){
        const c={B,T:design.T,h0:design.h0,W,V,fixedReserve:design.fixedReserve,buffer:design.buffer,mode,reservation};
        const a={B,W,V,mode,reservation,profile,n:0,notStarted:0,normal:0,exception:0,extraMatch:0,extraPairs:0,
          startedPairs:0,completedPairs:0,incompletePairs:0,correctInnings:0,wrongInnings:0,
          correctPostStopSum:0,wrongPostStopSum:0,correctPostTerminalSum:0,wrongPostTerminalSum:0,
          wallSum:0,hardOverrun:0};
        for(const pattern of design.patterns)for(const [latency,validation] of delays){
          const z=simulate(c,{pattern,latency,validation});
          a.n++;a.notStarted+=+(z.kind==='not-started');a.normal+=+(z.kind==='normal');a.exception+=+(z.kind==='exception');
          a.extraMatch+=+(z.extraCompleted>0);a.extraPairs+=z.extraCompleted;
          a.startedPairs+=z.startedPairs;a.completedPairs+=z.completedPairs;a.incompletePairs+=z.startedPairs-z.completedPairs;
          a.wallSum+=z.wallEnd;a.hardOverrun+=+(z.wallEnd>z.cut);
          for(const i of z.innings.filter(i=>i.kind==='normal')){
            if(i.correct){a.correctInnings++;a.correctPostStopSum+=i.postStop;a.correctPostTerminalSum+=i.postTerminal;}
            else{a.wrongInnings++;a.wrongPostStopSum+=i.postStop;a.wrongPostTerminalSum+=i.postTerminal;}
          }
        }
        rows.push(a);
      }
  return {design,rows};
}
