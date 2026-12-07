// Research-only objective sensitivity, matched to the roleRank baseline.
import {configs} from "../three-team-agreement-strategy/solve.mjs";
import {compare,key} from "../three-team-agreement-hazard/grid.mjs";
import {limits,sum} from "../three-team-agreement-reachability/solve.mjs";
export const objectives=Object.freeze(["roleWin","sumRank","sumWin"]);
export function cases(objective,B=13){
 if(!objectives.includes(objective)||![13,16,19].includes(B))throw Error("unsupported objective or budget");
 return configs([B]).map(c=>({...c,objective}));
}
export function validateSaved(rows,objective,baseline,B=13){
 const expected=cases(objective,B),map=new Map(rows.map(x=>[key(x),x])),old=new Map(baseline.map(x=>[key(x),x]));
 if(rows.length!==24||map.size!==24||expected.some(c=>!map.has(key(c)))||baseline.length!==24||old.size!==24||configs([B]).some(c=>!old.has(key(c))))throw Error("grid mismatch");
 const constant=objective.endsWith("Rank")?1.5:1;
 for(const r of rows){
  const prior=old.get(key({...r,objective:"roleRank"})),f=r.forward;
  if(r.status!=="verified"||prior.status!=="verified"||r.states!==r.expanded||r.states+r.terminalStates>limits.states||r.workEdges>limits.edges||!Number.isFinite(r.maxRegret)||r.maxRegret<0||r.maxRegret>1e-10||!Number.isFinite(r.maxSubgameRegret)||r.maxSubgameRegret<0||r.maxSubgameRegret>1e-8)throw Error("unverified or out of budget");
  for(const k of ["states","terminalStates","edges"])compare(r[k],prior[k]);
  compare(f.mass,1);compare(f.active+f.innings+f.unused+1,r.B);compare(sum(f.utility),constant);compare(f.utility,r.utility);
  for(const u of f.utility)if(!Number.isFinite(u)||u<0||u>1+1e-9)throw Error("utility");
  for(const k of ["strictWaitProbability","strictDelayProbability","mixedProbability","waitCaptureProbability"])if(!Number.isFinite(f[k])||f[k]<0||f[k]>1+1e-9)throw Error("probability");
  if(!Number.isFinite(f.missionAttempts)||!Number.isFinite(f.missionSuccess)||f.missionSuccess<0||f.missionSuccess>f.missionAttempts+1e-9||f.missionAttempts>f.innings+1e-9)throw Error("mission counts");
  if(r.share===0)compare(sum(f.partnerPoints),0);
 }
}
