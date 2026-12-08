// Research-only internal agreement state. No external authorization or location sharing.
const id=x=>typeof x==="string"&&x.length>0;
const tick=x=>Number.isSafeInteger(x)&&x>=0;
export function beginAgreement({inning,hunters,variant,share,start,deadline}){
 if(!id(inning)||!Array.isArray(hunters)||hunters.length!==2||!hunters.every(id)||new Set(hunters).size!==2||!["Eprime","F1","F2","F3"].includes(variant)||![2,3].includes(share)||variant!=="Eprime"&&share!==3||!tick(start)||!tick(deadline)||deadline<=start)throw Error("invalid agreement");
 return {inning,hunters:[...hunters].sort(),variant,share,start,deadline,phase:"pending",consents:[],stopped:[],releasedBy:[],lastTick:start,endedAt:null};
}
export function applyAgreement(state,event){
 const hold=why=>({kind:"hold",why,state});
 if(!event||!tick(event.tick)||event.inning!==state.inning||event.tick<state.lastTick)return hold("wrong-scope-or-order");
 if(state.phase==="ended")return hold("ended");
 const commit=patch=>({kind:"applied",state:{...state,...patch,lastTick:event.tick}});
 if(event.kind==="end"){if(event.tick>state.deadline)return hold("end-outside-window");return commit({phase:"ended",endedAt:event.tick,stopped:[...state.hunters]});}
 if(event.tick>=state.deadline)return hold("expired");
 if(!state.hunters.includes(event.actor))return hold("actor");
 if(event.kind==="stop-sharing"){return commit({stopped:[...new Set([...state.stopped,event.actor])].sort()});}
 if(event.kind==="consent"||event.kind==="reject"){
  if(state.phase!=="pending"||event.tick!==state.start||state.consents.includes(event.actor))return hold("consent-window-or-state");
  if(event.kind==="reject")return commit({phase:"independent"});
  const consents=[...state.consents,event.actor].sort();return commit({consents,phase:consents.length===2?"agreed":"pending"});
 }
 if(event.kind==="release"){
  if(state.variant==="Eprime"||state.phase!=="agreed")return hold("release-not-allowed");
  // A single release candidate. Same-tick bilateral release ordering remains unresolved.
  return commit({phase:"released",releasedBy:[event.actor],stopped:[...state.hunters]});
 }
 return hold("unknown-operation");
}
export function agreementForCapture(state,{inning,tick:at}){
 if(inning!==state.inning||!tick(at)||at<state.lastTick||at>=state.deadline||state.phase==="ended")return {kind:"hold",why:"scope-or-time"};
 if(at===state.start||state.phase==="released"&&at===state.lastTick)return {kind:"hold",why:"same-tick-boundary"};
 if(state.phase==="pending")return {kind:"hold",why:"consent-unresolved"};
 return {kind:"candidate",share:state.phase==="agreed"?state.share:0,variant:state.variant,released:state.phase==="released",releasedBy:[...state.releasedBy],sharing:false};
}
