import {advanceSynthetic} from "./advance.mjs";
import {terminal} from "../three-team-continuation/solve.mjs";
// Abstract no-mission scoring only; research candidates, not D019 or production scoring.
const nat=x=>Number.isSafeInteger(x)&&x>=0;
export function advanceScored({state,ledger,inning,nextRunner=null,nextInning=null,stop=false}){
 const hold=why=>({kind:"review-required",why,state});
 if(!state||!Array.isArray(state.teams)||!state.runnerTotals||Object.keys(state.runnerTotals).length!==3||state.teams.some(t=>!Object.hasOwn(state.runnerTotals,t)||!nat(state.runnerTotals[t]))||!nat(state.consumedTotal)||!["roleRank","sumRank"].includes(state.objective))throw Error("score history");
 const next=advanceSynthetic({state,ledger,inning,nextRunner,nextInning,stop,allowConsumed:true});
 if(next.kind!=="advanced")return next;
 const r=ledger.records.find(x=>x.match===state.match&&x.inning===inning),s=r.sourceResult;
 if(!Array.isArray(s.main)||s.main.length||!Array.isArray(s.sub)||s.sub.length)return hold("mission-policy-unresolved");
 const runnerTotals={...state.runnerTotals,[state.runner]:state.runnerTotals[state.runner]+20*s.L},consumedTotal=state.consumedTotal+r.consumed;
 if(!nat(consumedTotal)||Object.values(runnerTotals).some(x=>!nat(x)))return hold("score-overflow");
 const out={...next.state,runnerTotals,consumedTotal,ranking:null};
 if(out.phase==="ended"){
  const n=out.teams.map(t=>out.completed[t]),R=out.teams.map(t=>out.runnerTotals[t]),H=out.teams.map(t=>out.captureTotals[t]);
  if(n.some(x=>x<=0||x>=n.reduce((z,y)=>z+y,0))||R.some((x,j)=>!nat(x+H[j])))return hold("terminal-score");
  out.ranking=Object.fromEntries(out.teams.map((t,j)=>[t,Number(terminal(n,R,H,state.objective)[j])/12]));
 }
 return {kind:"advanced",state:out};
}
