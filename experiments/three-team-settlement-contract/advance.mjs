import {roleCandidates} from "./boundary.mjs";
// Synthetic abstract time only. Trusted internal capture ledger; no production state mutation.
const nat=x=>Number.isSafeInteger(x)&&x>=0;
const id=x=>typeof x==="string"&&x.length>0;
const total=a=>a.reduce((s,x)=>s+x,0);
const canonical=x=>Array.isArray(x)?"["+x.map(canonical).join(",")+"]":x&&typeof x==="object"?"{"+Object.keys(x).sort().map(k=>JSON.stringify(k)+":"+canonical(x[k])).join(",")+"}":JSON.stringify(x);
export function advanceSynthetic({state,ledger,inning,nextRunner=null,nextInning=null,stop=false,allowConsumed=false}){
 const hold=why=>({kind:"review-required",why,state});
 if(!state||!id(state.match)||!id(inning)||!Array.isArray(state.teams)||state.teams.length!==3||!state.teams.every(id)||new Set(state.teams).size!==3||!["M0","M1","M2"].includes(state.model)||!Array.isArray(state.applied)||!Array.isArray(ledger?.records)||typeof stop!=="boolean"||typeof allowConsumed!=="boolean")throw Error("invalid input");
 const teams=state.teams;
 for(const v of [state.completed,state.planned,state.captureTotals])if(!v||Object.keys(v).length!==3||teams.some(t=>!Object.hasOwn(v,t)||!nat(v[t])))throw Error("invalid history");
 const matches=ledger.records.filter(r=>r.match===state.match&&r.inning===inning);
 if(matches.length!==1)return hold("missing-or-duplicate-settlement");
 const r=matches[0],prior=state.applied.filter(x=>x.inning===inning),signature=canonical(r);
 if(prior.length>1)return hold("duplicate-history");
 if(prior.length===1)return prior[0].signature===signature?{kind:"duplicate",state}:hold("settlement-conflict");
 if(stop||state.phase!=="running")return hold("stopped");
 if(state.inning!==inning||r.roles?.runner!==state.runner||!Array.isArray(r.roles?.hunters)||r.roles.hunters.length!==2||new Set([r.roles.runner,...r.roles.hunters]).size!==3||r.roles.hunters.some(t=>!teams.includes(t))||!teams.includes(state.runner))return hold("role-or-inning-mismatch");
 const cap=state.cap,remaining=state.remaining,N=total(teams.map(t=>state.completed[t])),s=r.sourceResult;
 if(![1,2].includes(cap)||!nat(remaining)||!Number.isSafeInteger(N)||!s||s.kind!=="normal"||s.T!==cap||!nat(s.L)||s.L>cap||!["capture","cap"].includes(s.reason)||remaining<(state.model==="M0"?3:(3-N%3)*(cap+1)))return hold("invalid-reservation-or-time");
 if(state.model==="M0"&&cap!==2||state.model==="M1"&&cap!==2)return hold("invalid-cap");
 if(!Array.isArray(r.allocations)||r.allocations.length!==3||new Set(r.allocations.map(a=>a.team)).size!==3||r.allocations.some(a=>!teams.includes(a.team)||!nat(a.points)||a.team===state.runner&&a.points!==0)||!nat(r.awarded)||total(r.allocations.map(a=>a.points))!==r.awarded||!nat(r.consumed)||(!allowConsumed&&r.consumed!==0))return hold("invalid-pool");
 if(allowConsumed){
  if(!nat(r.policy?.Q)||r.policy.Q!==30*cap||r.awarded+r.consumed!==(s.reason==="capture"?r.policy.Q:0))return hold("pool-total");
  if(r.consumed>0){
   const a=r.agreement;
   if(s.reason!=="capture"||!a?.released||!["F1","F2","F3"].includes(a.variant)||r.captureTeams.length!==1||!Array.isArray(a.releasedBy)||a.releasedBy.length!==1||!r.roles.hunters.includes(a.releasedBy[0])||!r.captureTeams.includes(r.captor))return hold("consumed-attribution");
   const expected=a.variant==="F1"||a.variant==="F3"&&!a.releasedBy.includes(r.captor)?r.policy.Q*7/10:r.policy.Q/2;
   if(r.awarded!==expected||r.allocations.some(x=>x.points!==(x.team===r.captor?expected:0)))return hold("consumed-allocation");
  }
 }
 const t=remaining-s.L-1,completed={...state.completed},planned={...state.planned},captureTotals={...state.captureTotals};
 completed[state.runner]++;planned[state.runner]+=cap;for(const a of r.allocations)captureTotals[a.team]+=a.points;
 if(!nat(t)||[completed,planned,captureTotals].some(v=>teams.some(k=>!nat(v[k]))))return hold("overflow");
 const n=N+1,newCap=state.model==="M0"?(t>=3?2:0):n%3?cap:t>=9?2:state.model==="M2"&&t>=6?1:0;
 if(newCap===0){
  if(nextRunner!==null||nextInning!==null||teams.some(k=>completed[k]===0)||state.model!=="M0"&&teams.some(k=>completed[k]!==completed[teams[0]]||planned[k]!==planned[teams[0]]))return hold("terminal-invariant");
 }else{
  const c=roleCandidates({record:r,completed,model:state.model});
  if(!c.candidates.includes(nextRunner)||!id(nextInning)||nextInning===inning||state.applied.some(x=>x.inning===nextInning))return hold("invalid-next-role");
 }
 return {kind:"advanced",state:{...state,completed,planned,captureTotals,remaining:t,cap:newCap,phase:newCap?"running":"ended",runner:nextRunner,inning:nextInning,applied:[...state.applied,{inning,signature}]}};
}
