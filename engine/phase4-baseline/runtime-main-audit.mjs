// Internal research audit only: no authority, no score or notification write.
// Use the classified mission rows supplied to D020, not reconstructed
// receipts from final outcomes. Missing negative evidence remains missing.
import {auditFixtureEvidenceLedger} from '../../experiments/phase5-missions/main-evidence-ledger-audit.mjs';
import {resolveFixtureResult} from '../../experiments/phase5-missions/main-result-evidence.mjs';
const tick=x=>Number.isSafeInteger(x)&&x>=0;
const hold=reason=>({kind:'hold',reason});

export function auditRuntimeMain({match,inning,revision,source,mainPlan,missionRows,notices,asOf}){
 if(!tick(asOf)||!Array.isArray(mainPlan)||!Array.isArray(missionRows)||!Array.isArray(notices))
   throw new TypeError('runtime main audit');
 const outcomes=missionRows.filter(r=>r?.kind==='main-achieve'&&r.inning===inning&&r.gate===true&&
   r.verdict==='verified').map(r=>({inning,target:r.target,id:r.id,status:'achieved',
   cause:'verified-achievement',endedAt:r.tick,resolvedAt:r.resolvedAt,receipt:r.receipt,verified:true}));
 // No responsibility classification has been supplied by this runtime.
 const attributions=[];
 const checks=notices.map(n=>{
   const plan=mainPlan.find(p=>p.id===n.main.id);
   if(!plan||n.main.deadline!==plan.deadline||!tick(n.tick)||n.tick<plan.deadline||
      n.tick>asOf||n.attributes.length!==0)return {id:n.main.id,tick:n.tick,consistent:false};
   const resolved=resolveFixtureResult({inning,main:{id:plan.id,deadline:plan.deadline},issueAt:plan.start,
     slot:n.tick,outcomes,attributions});
   return {id:plan.id,tick:n.tick,consistent:n.status===(resolved?.status??'pending')};
 });
 const audit=checks.some(n=>!n.consistent)?hold('notice-prefix-mismatch'):
   source?.kind!=='settled'||source.proof!=='direct'?hold('no-direct-settlement'):
   auditFixtureEvidenceLedger({match,inning,revision,source,ledger:source.ledger,mainPlan,
     outcomes,attributions,asOf});
 return {audit,noticeChecks:checks,evidenceCount:outcomes.length,
   evidenceBasis:'same-classified-rows-as-settlement',authorization:false};
}
