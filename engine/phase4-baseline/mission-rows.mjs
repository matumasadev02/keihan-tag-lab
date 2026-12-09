import {missionPlan} from './region-evidence.mjs';
const tick=x=>Number.isSafeInteger(x)&&x>=0;
const canonical=x=>Array.isArray(x)?'['+x.map(canonical).join(',')+']':
  x&&typeof x==='object'?'{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}':JSON.stringify(x);

// D027: movement initiation audit, not a fare, balance, reward, or arrival.
// Only the trusted fixture runner supplies these events. No paid system.
export function recordFreeMoves(ledger,{match,inning,events}){
  const rows=events.flatMap((e,index)=>e.kind==='action'&&['walking','on-train'].includes(e.position?.mode)?
    [{id:JSON.stringify([match,inning,index]),team:e.team,at:e.at,mode:e.position.mode,charge:0}]:[]);
  const byId=new Map(ledger.map(r=>[r.id,r]));
  for(const r of rows){
    if(byId.has(r.id)&&canonical(byId.get(r.id))!==canonical(r))return {kind:'hold',ledger};
    byId.set(r.id,r);
  }
  return {kind:'recorded',ledger:[...byId.values()]};
}

const missionKinds=['main-achieve','request','offer','generation-failed','accept','reject','abandon','sub-achieve','sub-interrupt'];
export function mergeFixtureRows(captures,rows,config){
  if(!Array.isArray(rows)||!Array.from(rows).every(r=>r?.gate===true&&r.inning===config.inning&&
    missionKinds.includes(r.kind)&&tick(r.seq)&&tick(r.receipt)&&typeof r.id==='string'&&r.id.length>0))
    throw new TypeError('classified mission fixture');
  if(new Set(rows.map(r=>r.seq)).size!==rows.length||
    new Set(rows.map(r=>JSON.stringify([r.actor,r.id]))).size!==rows.length)
    throw new TypeError('duplicate mission fixture');
  const ordered=[...rows].sort((a,b)=>a.seq-b.seq);
  if(ordered.some((r,i)=>i&&r.receipt<ordered[i-1].receipt))throw new TypeError('mission receipt order');
  return [...captures.map(r=>({r,stream:0})),...rows.map(r=>({r,stream:1}))]
    .sort((a,b)=>a.r.receipt-b.r.receipt||a.stream-b.stream||a.r.seq-b.r.seq)
    .map(({r},index)=>({...r,seq:index+1}));
}

export function missionSettings(byRunner,teams,runner){
  if(byRunner===null)return {};
  if(!byRunner||Object.getPrototypeOf(byRunner)!==Object.prototype||Object.keys(byRunner).some(t=>!teams.includes(t)))throw new TypeError('mission fixture map');
  const x=byRunner[runner]??{};
  if(!x||Object.getPrototypeOf(x)!==Object.prototype||Object.keys(x).some(k=>!['subScript','subWait','autoSub','autoSubVerified','visitMission','visitVerified','regionOptions'].includes(k)))throw new TypeError('mission fixture settings');
  return {...x};
}
// Relative synthetic records only. Each clock field is shifted once,
// durations (including challengeLength) and generation IDs stay unchanged.
export function absoluteMissionRows(played,start,settings){
  const shift=x=>{const t=x+start;if(!tick(x)||!tick(t))throw new RangeError('mission clock');return t;};
  const rows=[...(played.generatedMissionRows??[]),...(played.subRows??[])].sort((a,b)=>a.receipt-b.receipt||a.seq-b.seq);
  const plan=played.mainPlan??(settings.visitMission?missionPlan():[]);
  return {mainPlan:plan.map(m=>({...m,start:shift(m.start),deadline:shift(m.deadline)})),
    missionRows:rows.map((r,i)=>{const x={...r,seq:i+1};for(const k of ['tick','receipt','resolvedAt','deadline'])if(Object.hasOwn(x,k))x[k]=shift(x[k]);return x;})};
}
