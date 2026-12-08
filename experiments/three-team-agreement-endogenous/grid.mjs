import {cases} from "./solve.mjs";
import {limits,sum} from "../three-team-agreement-reachability/solve.mjs";
import {compare} from "../three-team-agreement-hazard/grid.mjs";
export const key=r=>JSON.stringify([r.B,r.model,r.share,r.bonus,r.mode,r.simultaneous,r.objective,r.consentSelection,r.selection]);
export function validate(rows,graph,baseline){
 const expected=cases(13),m=new Map(rows.map(r=>[key(r),r]));if(rows.length!==24||m.size!==24||expected.some(c=>!m.has(key(c))))throw Error("grid");
 for(const r of rows){const g=graph.find(x=>x.model===r.model&&x.share===r.share&&x.B===r.B);
 if(!g||g.status!=="complete"||r.status!=="verified")throw Error("unverified");
 for(const k of ["consentStates","pursuitStates","terminalStates","expandedConsent","expandedPursuit","consentEdges","pursuitEdges","keys","edges"])compare(r[k],g[k]);
 if(r.keys>limits.states||r.workEdges>limits.edges||r.workEdges<r.edges||!Number.isFinite(r.maxRegret)||r.maxRegret<0||r.maxRegret>1e-10||!Number.isFinite(r.maxSubgameRegret)||r.maxSubgameRegret<0||r.maxSubgameRegret>1e-8)throw Error("bounds");
 const f=r.forward;compare(f.mass,1);compare(f.active+f.innings+f.unused+1,r.B);compare(sum(f.utility),1.5);compare(f.utility,r.utility);
 for(const k of ["everAgreed","agreedInnings","weakMutualInnings","strictMutualInnings","missionAttempts","missionSuccess","captures","waitInnings","strictWaitInnings","strictDelayInnings","waitingPartnerPoints"])if(!Number.isFinite(f[k])||f[k]<-1e-10)throw Error("forward");
 if(f.everAgreed>1+1e-9||f.agreedInnings>f.innings+1e-9||f.strictMutualInnings>f.weakMutualInnings+1e-9||f.weakMutualInnings>f.innings+1e-9)throw Error("forward bounds");
 if(r.consentSelection==="agree-first")compare(f.agreedInnings,f.weakMutualInnings);
 else {compare(f.everAgreed,0);compare(f.agreedInnings,0);compare(f.waitingPartnerPoints,0);const b=baseline.find(x=>x.B===r.B&&x.model===r.model&&x.share===0&&x.selection===r.selection);if(!b)throw Error("missing zero control");compare(r.utility,b.utility);for(const k of ["innings","active","unused","missionAttempts","missionSuccess","captures","waitInnings","R","H"])compare(f[k],b.forward[k]);}
 }
}
