// Finite observer-channel research. No actual network, UI, or public protocol.
import {integrate} from '../event-adjudication-e4a/adapter.mjs';
import {emptyLedger,publicFrame} from '../event-adjudication-e3/lifecycle.mjs';
export const policies=['A','B','C','D'];
export const contexts=['cap','capture','safety'];
export const channels=['frame','notification','response','balance','transition'];
export const slots=[0,10,20,30,40,50,60,70,80,90,100,110,120,130];
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const canonical=x=>Array.isArray(x)?'['+x.map(canonical).join(',')+']':
  x&&typeof x==='object'?'{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}':JSON.stringify(x);
const ev=(seq,t,kind,target,actor='R',extra={})=>({gate:true,inning:'i',id:'e'+seq,seq,tick:t,receipt:t,kind,target,actor,
  verdict:'verified',resolvedAt:t,...extra});
const req=ev(1,1,'request','s1','R',{deadline:10});
const offer=ev(2,2,'offer','s1','S',{deadline:8,challengeLength:50});
const accept=ev(3,3,'accept','s1');
export function worlds(){
  const a=[req,offer,accept];
  return [
    {id:'none',raw:[]},
    {id:'failed-generation',raw:[req,ev(2,4,'generation-failed','s1','S')]},
    {id:'rejected',raw:[req,offer,ev(3,3,'reject','s1')]},
    {id:'achieved-early',raw:[...a,ev(4,20,'sub-achieve','s1')]},
    {id:'achieved-late',raw:[...a,ev(4,40,'sub-achieve','s1')]},
    {id:'abandoned',raw:[...a,ev(4,30,'abandon','s1')]},
    {id:'unresolved-conflict',raw:[...a,ev(4,20,'sub-achieve','s1'),ev(5,20,'abandon','s1')]},
    {id:'unresolved-proof',raw:[...a,ev(4,20,'sub-achieve','s1','R',{verdict:'pending'})]}
  ];
}
const publicConfig=context=>{
  if(!contexts.includes(context))throw new RangeError('context');
  const stop=context==='cap'?null:{tick:60,kind:context==='safety'?'safety':'capture'};
  const bound=stop?.tick??100;
  return {inning:'i',s:0,T:100,W:10,V:5,now:bound+15,closedThrough:bound+10,hard:200,stop,
    runner:'R',hunters:['H'],systemActors:['S'],mainPlan:[{id:'m',start:0,deadline:100}]};
};
export function observe(context,world,policy){
  if(!policies.includes(policy))throw new RangeError('policy');
  const cfg=publicConfig(context),bound=cfg.stop?.tick??100,barrier=cfg.now;
  const raw=context==='capture'?[...world.raw,ev(100,60,'capture',null,'H')]:world.raw.slice();
  const result=integrate({match:'observer',revision:'v1',config:cfg,raw,ledger:emptyLedger()});
  // E4a holds private conflicts/uncertainty. Shared public safety holds all worlds.
  const settled=result.kind==='settled',hold=!settled;
  const ends=result.life?.sub?.filter(s=>s.result?.status==='achieved').map(s=>s.result.t)??[];
  // Illustrative leakage proxies, NOT real measured latency/bytes/resource economics.
  const privateOps=world.raw.map(e=>e.tick);
  const messages=[],frame=[],response=[],balance=[],transition=[];
  // A: direct private event activity; B: frame-only whitelist but observable ancillary channels.
  // C: fixed public trace until common barrier; reveal readiness thereafter.
  // D: common hold at barrier through finite horizon even in settled worlds (cost).
  if(policy==='A')for(const t of privateOps)messages.push({t,type:'private-activity'});
  // Safety bypass is public and immediate in every policy, never batched.
  if(context==='safety')messages.push({t:bound,type:'safety-stop'});
  if(context==='capture')messages.push({t:bound,type:'public-capture-stop'});
  const masked=policy==='C'||policy==='D';
  const release=policy==='D'?null:settled?barrier:null;
  if(policy!=='D')messages.push({t:barrier,type:settled?'ready':'hold'});
  for(const t of slots){
    const ended=release!==null&&t>=release;
    const phase=t<bound?'active':ended?'ended':'stopped';
    frame.push(publicFrame({inning:'i',releaseTick:t,publicMain:t<bound?{id:'m',kind:'visit',condition:'fixed-public-set',deadline:100}:null,
      publicPhase:phase,safetyStop:context==='safety'&&t>=bound}));
    response.push({t,units:masked?10:10+privateOps.filter(v=>v<=t).length});
    balance.push({t,units:masked?10:10+ends.filter(v=>v<=t).length});
    transition.push({t,nextReady:ended});
  }
  messages.sort((a,b)=>cmp(a.t,b.t)||cmp(a.type,b.type));
  return {trace:{frame,notification:messages,response,balance,transition},
    settled,hold,barrier,release,withheld:policy==='D'&&settled};
}
// Observers know the public context. Classify complete finite traces, or prefixes.
export function signature(trace,selected=channels,until=Infinity){
  return canonical(Object.fromEntries(selected.map(k=>[k,trace[k].filter(x=>(x.t??x.releaseTick)<=until)])));
}
export function metrics(observations,selected=channels,until=Infinity){
  const groups=new Map();
  for(const o of observations){
    const k=signature(o.trace,selected,until);groups.set(k,(groups.get(k)??0)+1);
  }
  const n=observations.length;
  if(!n)throw new RangeError('empty observer set');
  const sizes=[...groups.values()].sort((a,b)=>a-b);
  const entropy=sizes.reduce((h,k)=>h-k/n*Math.log2(k/n),0);
  return {worlds:n,classes:sizes.length,classSizes:sizes,
    distinguishablePairs:n*(n-1)/2-sizes.reduce((a,k)=>a+k*(k-1)/2,0),
    totalPairs:n*(n-1)/2,uniformInfoBits:Number(entropy.toFixed(9)),
    uniformGuessSuccess:sizes.length/n};
}
export function runStudy(){
  const rows=[];
  for(const context of contexts)for(const policy of policies){
    const obs=worlds().map(w=>observe(context,w,policy));
    const barrier=obs[0].barrier;
    rows.push({context,policy,barrier,
      preBarrier:metrics(obs,channels,barrier-1),full:metrics(obs),
      isolated:Object.fromEntries(channels.map(k=>[k,metrics(obs,[k])])),
      settled:obs.filter(o=>o.settled).length,withheld:obs.filter(o=>o.withheld).length,
      hold:obs.filter(o=>o.hold).length});
  }
  return {policies,contexts,channels,slots,rows};
}
