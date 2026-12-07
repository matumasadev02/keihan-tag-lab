// Research only: reward sensitivity, matched to asymmetric bonus=1 baseline.
import {configs} from "../three-team-agreement-strategy/solve.mjs";
import {compare,key} from "../three-team-agreement-hazard/grid.mjs";
import {limits,sum,enumerate} from "../three-team-agreement-reachability/solve.mjs";
export const bonuses=Object.freeze([0,2]);
export function cases(bonus,B=13){
 if(!bonuses.includes(bonus)||![13,16,19].includes(B))throw Error("unsupported bonus or budget");
 return configs([B]).map(c=>({...c,bonus}));
}
export function validateSaved(rows,bonus,{checkGraph=true,B=13}={}){
 const expected=cases(bonus,B),map=new Map(rows.map(x=>[key(x),x]));
 if(rows.length!==expected.length||map.size!==expected.length||expected.some(c=>!map.has(key(c))))throw Error("grid mismatch");
 for(const row of rows){
  const f=row.forward;
  if(row.status!=="verified"||row.states!==row.expanded||row.states+row.terminalStates>limits.states||row.workEdges>limits.edges||!Number.isFinite(row.maxRegret)||row.maxRegret<0||row.maxRegret>1e-10||!Number.isFinite(row.maxSubgameRegret)||row.maxSubgameRegret<0||row.maxSubgameRegret>1e-8)throw Error("unverified or out of budget");
  compare(f.mass,1);compare(f.active+f.innings+f.unused+1,row.B);compare(sum(f.utility),1.5);compare(f.utility,row.utility);
  for(const k of ["strictWaitProbability","strictDelayProbability","mixedProbability","waitCaptureProbability"])if(!Number.isFinite(f[k])||f[k]<0||f[k]>1+1e-9)throw Error("probability");
  if(!Number.isFinite(f.missionAttempts)||!Number.isFinite(f.missionSuccess)||f.missionSuccess<0||f.missionSuccess>f.missionAttempts+1e-9||f.missionAttempts>f.innings+1e-9)throw Error("mission counts");
  if(row.selection==="pursue"){
   const other=map.get(key({...row,selection:"wait"}));
   for(const k of ["states","terminalStates","edges"])compare(row[k],other[k]);
   if(checkGraph){const graph=enumerate(row);if(graph.status!=="complete")throw Error("graph unresolved");for(const k of ["states","terminalStates","edges"])compare(row[k],graph[k]);}
  }
 }
}
