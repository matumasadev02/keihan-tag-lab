import {evaluate,deterministic,configs} from "../three-team-agreement-strategy/solve.mjs";
import {analyzeLocal} from "./local.mjs";
export function cases(B=13){if(![13,19].includes(B))throw Error("budget");return configs([B]).filter(x=>(B===13?["M0","M2"]:["M1","M2"]).includes(x.model)&&[0,3,5].includes(x.share));}
export function m0Cases(){const base=configs([19]).filter(c=>c.model==="M0"&&[0,3,5].includes(c.share));return [...base,...base.filter(c=>c.share===5).flatMap(c=>["roleWin","sumRank","sumWin"].map(objective=>({...c,objective})))];}
export function evaluateLocal(c,options={}){
 const metrics={states:0,weakPair:0,strictPair:0,hunterWeakPair:0,hunterStrictPair:0,king:0,localImpossible:0,uncertainImpossible:0,maxPairGain:0,maxKingShift:0},examples={};
 const base=evaluate(c,{...options,onState:x=>{
 const r=analyzeLocal(x);metrics.states++;
 const pairs=[["weakPair",r.pair],["strictPair",r.pair.filter(p=>p.strict)],["hunterWeakPair",r.pair.filter(p=>p.bothHunters)],["hunterStrictPair",r.pair.filter(p=>p.bothHunters&&p.strict)],["king",r.king]];
 for(const [k,a] of pairs)if(a.length){metrics[k]++;if(!examples[k])examples[k]={state:x.state,policy:x.policy,witness:a[0]};}
 if(r.localImpossible.length)metrics.localImpossible++;if(r.uncertainImpossible.length)metrics.uncertainImpossible++;
 for(const p of r.pair)metrics.maxPairGain=Math.max(metrics.maxPairGain,p.actors.reduce((s,j)=>s+p.delta[j],0));
 for(const k of r.king)metrics.maxKingShift=Math.max(metrics.maxKingShift,...k.winDelta.map(Math.abs));
 }});
 if(base.status!=="verified")return {config:c,status:"unresolved",base:deterministic(base)};
 if(metrics.states!==base.states)throw Error("state diagnostic mismatch");
 return {config:c,status:"verified",base:deterministic(base),metrics,examples,strongImpossible:"unknown",correlatedMixtures:"not-tested",firstVisitProbability:"not-tested"};
}
