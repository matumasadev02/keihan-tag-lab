import {configs} from "../three-team-agreement-strategy/solve.mjs";
import {compare,key} from "../three-team-agreement-hazard/grid.mjs";
import {limits,sum} from "../three-team-agreement-reachability/solve.mjs";
export function cases(B){if(![13,16,19].includes(B))throw Error("budget");return configs([B]).map(c=>({...c,simultaneous:"equal"}));}
export function validate(rows,graph,B){
 const expected=cases(B),m=new Map(rows.map(r=>[key(r),r]));
 if(rows.length!==24||m.size!==24||expected.some(c=>!m.has(key(c))))throw Error("grid");
 for(const r of rows){
  const g=graph.find(x=>x.B===B&&x.model===r.model&&x.share===r.share&&x.simultaneous==="equal");
  if(!g)throw Error("missing graph");
  for(const k of ["states","terminalStates","edges","expanded"])compare(r[k],g[k]);
  if(g.status==="unresolved"){
   if(r.status!=="unresolved"||r.stage!=="preflight"||r.reason!==g.reason||r.countsAreLowerBounds!==true||r.forward!==undefined||r.utility!==undefined)throw Error("preflight stop");
   continue;
  }
  if(g.status!=="complete"||r.status!=="verified"||r.states!==r.expanded||r.states+r.terminalStates>limits.states||r.workEdges>limits.edges||!Number.isFinite(r.maxRegret)||r.maxRegret<0||r.maxRegret>1e-10||!Number.isFinite(r.maxSubgameRegret)||r.maxSubgameRegret<0||r.maxSubgameRegret>1e-8)throw Error("verification");
  const f=r.forward;compare(f.mass,1);compare(f.active+f.innings+f.unused+1,r.B);compare(sum(f.utility),1.5);compare(f.utility,r.utility);
  for(const k of ["strictWaitProbability","strictDelayProbability","mixedProbability","waitCaptureProbability"])if(!Number.isFinite(f[k])||f[k]<0||f[k]>1+1e-9)throw Error("probability");
  if(r.share===0){compare(sum(f.waitingPartnerPoints),0);compare(sum(f.strictWaitingPartnerPoints),0);}
 }
}
