import {emptyCaptureLedger,settleCapturePool} from "./capture.mjs";
import {agreementForCapture} from "./agreement.mjs";
import {publicProjection} from "./boundary.mjs";
// Synthetic trusted snapshot boundary. The caller must finalize agreement events independently.
const nat=x=>Number.isSafeInteger(x)&&x>=0;
const canonical=x=>Array.isArray(x)?"["+x.map(canonical).join(",")+"]":x&&typeof x==="object"?"{"+Object.keys(x).sort().map(k=>JSON.stringify(k)+":"+canonical(x[k])).join(",")+"}":JSON.stringify(x);
export function settleAgreedCapture({snapshot,ledger,...input}){
 if(!Array.isArray(ledger?.records))throw Error("ledger");
 const hold=why=>({kind:"review-required",why,ledger,emitted:[]});
 // Reuse D020 source/revision/correction/roles checks before consulting agreement history.
 const base=settleCapturePool({...input,policy:{...input.policy,share:0},ledger:emptyCaptureLedger()});
 if(base.kind!=="settled")return hold(base.why);
 const r=base.ledger.records[0],s=r.sourceResult,a=snapshot?.state,t=s.terminal;
 if(snapshot?.match!==input.match||snapshot?.revision!==input.revision||snapshot.unresolved!==false||!nat(snapshot.closedThrough)||snapshot.closedThrough<t||!a||a.inning!==input.inning||canonical(a.hunters)!==canonical(r.roles.hunters)||a.start!==t-s.L||a.deadline!==a.start+s.T)return hold("agreement-snapshot");
 let share=0,released=false,variant=a.variant,releasedBy=[];
 if(r.captor!==null){
 const c=agreementForCapture(a,{inning:input.inning,tick:t});if(c.kind!=="candidate")return hold(c.why);
 ({share,released,variant,releasedBy}=c);
 }
 if(released&&(r.captureTeams.length!==1||releasedBy.length!==1||!r.roles.hunters.includes(releasedBy[0])))return hold("release-attribution-unresolved");
 if(!["Eprime","F1","F2","F3"].includes(variant)||![0,2,3].includes(share)||released&&variant==="Eprime")return hold("agreement-policy");
 const Q=r.policy.Q;
 if(r.captor!==null){
  if(released){
   const points=variant==="F1"||variant==="F3"&&!releasedBy.includes(r.captor)?Q*7/10:Q/2;
   r.allocations=r.allocations.map(x=>({...x,points:x.team===r.captor?points:0}));r.awarded=points;r.consumed=Q-points;
  }else{
   const normal=settleCapturePool({...input,policy:{...input.policy,share},ledger:emptyCaptureLedger()});if(normal.kind!=="settled")return hold(normal.why);
   r.allocations=normal.ledger.records[0].allocations;r.awarded=normal.ledger.records[0].awarded;
  }
 }
 r.policy={...r.policy,share};r.agreement={variant,share,released,releasedBy:[...releasedBy],state:a,closedThrough:snapshot.closedThrough};
 if(!nat(r.awarded)||!nat(r.consumed)||r.allocations.some(x=>!nat(x.points))||r.allocations.reduce((z,x)=>z+x.points,0)!==r.awarded||r.awarded+r.consumed!==(r.captor===null?0:Q))throw Error("pool conservation");
 const prior=ledger.records.filter(x=>x.key===r.key);if(prior.length>1)return hold("duplicate-ledger-key");
 if(prior.length===1)return canonical(prior[0])===canonical(r)?{kind:"settled",duplicate:true,ledger,emitted:[]}:hold("capture-pool-conflict");
 return {kind:"settled",duplicate:false,ledger:{records:[...ledger.records,r]},emitted:[{key:r.key,allocations:r.allocations,awarded:r.awarded,consumed:r.consumed}]};
}
// Publication authorization is supplied separately; no private agreement fields are emitted.
export function projectAgreedSettlement({record,tick,publicPhase,publicationAt,authorized=false}){
 if(!record||record.sourceResult?.kind!=="normal")throw Error("settled record required");
 return publicProjection({tick,publicPhase,publication:authorized?{authorized:true,at:publicationAt,inning:record.inning,reason:record.sourceResult.reason}:null});
}
