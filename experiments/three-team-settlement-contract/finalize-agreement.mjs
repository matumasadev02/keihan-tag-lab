import {beginAgreement,applyAgreement} from "./agreement.mjs";
// Eprime only: trusted finalized prefix, not transport finality or authentication.
const id=x=>typeof x==="string"&&x.length>0,tick=x=>Number.isSafeInteger(x)&&x>=0;
export function finalizeEprime({match,revision,config,terminal,closedThrough,events}){
 const hold=why=>({kind:"review-required",why});
 if(!id(match)||!id(revision)||!Array.isArray(events)||!tick(terminal)||!tick(closedThrough)||config?.variant!=="Eprime")throw Error("invalid input");
 let state=beginAgreement(config);
 if(terminal<=state.start||terminal>state.deadline||closedThrough<terminal)return hold("unclosed-or-boundary");
 const seen=new Map(),votes=new Map(),stops=[];
 for(const e of events){
  if(!e||!id(e.id)||!tick(e.tick)||e.inning!==state.inning||!state.hunters.includes(e.actor)||!["consent","reject","stop-sharing"].includes(e.kind)||!["verified","invalid","pending"].includes(e.verdict)||e.tick<state.start||e.tick>=state.deadline)return hold("event-scope");
  if(e.tick>terminal)continue;
  const value=JSON.stringify([e.inning,e.tick,e.actor,e.kind,e.verdict]);
  if(seen.has(e.id)){if(seen.get(e.id)!==value)return hold("event-conflict");continue;}
  seen.set(e.id,value);
  if(e.verdict==="pending")return hold("unresolved-event");
  if(e.verdict==="invalid")continue;
  if(e.kind==="stop-sharing"){stops.push(e);continue;}
  if(e.tick!==state.start)return hold("late-consent");
  if(votes.has(e.actor)&&votes.get(e.actor)!==e.kind)return hold("conflicting-votes");
  votes.set(e.actor,e.kind);
 }
 if(state.hunters.every(h=>votes.get(h)==="consent")){for(const actor of state.hunters)state=applyAgreement(state,{kind:"consent",actor,tick:state.start,inning:state.inning}).state;}
 else state={...state,phase:"independent",consents:state.hunters.filter(h=>votes.get(h)==="consent")};
 for(const e of stops.sort((a,b)=>a.tick-b.tick||a.actor.localeCompare(b.actor)||a.id.localeCompare(b.id))){
  const r=applyAgreement(state,e);if(r.kind!=="applied")return hold("stop-conflict");state=r.state;
 }
 return {kind:"finalized",snapshot:{match,revision,closedThrough:terminal,unresolved:false,state}};
}
