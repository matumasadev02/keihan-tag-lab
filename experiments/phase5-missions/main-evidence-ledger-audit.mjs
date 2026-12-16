// Offline #22 audit, never an input to live notification or responsibility.
// Read only the final direct settlement; do not infer the historical receipt
// time from the terminal ledger, or use a later settlement to publish earlier.
import {resolveFixtureResult} from './main-result-evidence.mjs';
const id=x=>typeof x==='string'&&x.length>0;
const tick=x=>Number.isSafeInteger(x)&&x>=0;
const hold=reason=>({kind:'hold',reason});
const canon=x=>Array.isArray(x)?'['+x.map(canon).join(',')+']':
 x&&typeof x==='object'?'{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canon(x[k])).join(',')+'}':JSON.stringify(x);

export function auditFixtureEvidenceLedger({match,inning,revision,source,ledger,mainPlan,outcomes,attributions,asOf}){
 if(![match,inning,revision].every(id)||!tick(asOf)||!Array.isArray(mainPlan)||
    !Array.isArray(outcomes)||!Array.isArray(attributions))throw new TypeError('fixture audit scope');
 if(source?.kind!=='settled'||source.proof!=='direct'||!Array.isArray(ledger?.settlements)||
    !Array.isArray(ledger.corrections)||!Array.isArray(ledger.appliedEffects))return hold('no-direct-settlement');
 if(ledger.corrections.some(c=>c.match===match&&c.inning===inning))return hold('correction-pending');
 const rows=ledger.settlements.filter(x=>x.match===match&&x.inning===inning);
 if(rows.length!==1||rows[0].payload?.revision!==revision||
    canon(rows[0].payload.result)!==canon(source.result))return hold('settlement-mismatch');
 const result=rows[0].payload.result;
 if(result?.kind!=='normal'||!tick(result.terminal)||asOf<result.terminal||
    !Array.isArray(result.main)||!Array.isArray(rows[0].payload.effects))return hold('not-final-audit');
 const plans=new Map();
 for(const m of mainPlan){
   if(!id(m?.id)||!tick(m.start)||!tick(m.deadline)||m.deadline-m.start<2||plans.has(m.id))
     throw new TypeError('fixture main plan');
   plans.set(m.id,m);
 }
 if(result.main.length!==plans.size||new Set(result.main.map(m=>m.id)).size!==plans.size||
    result.main.some(m=>!plans.has(m.id)||m.start!==plans.get(m.id).start||m.deadline!==plans.get(m.id).deadline))
   return hold('plan-mismatch');
 const ended=result.main.filter(m=>m.result!==null);
 if(result.main.some(m=>m.result===null?m.start<result.terminal:
    m.phase!=='ended'||m.start>=result.terminal))return hold('lifecycle-mismatch');
 const byId=new Map(ended.map(m=>[m.id,m]));
 const effects=rows[0].payload.effects.filter(e=>e.payload?.type==='main');
 if(effects.length!==ended.length||ended.some(m=>{
   const effectId=JSON.stringify([match,inning,'main',m.id,'end']);
   const es=effects.filter(e=>e.id===effectId);
   const p=es[0]?.payload;
   return es.length!==1||ledger.appliedEffects.filter(x=>x===effectId).length!==1||
     p.kind!=='d020-end-record'||p.entity!==m.id||
     ['status','t','cause','attribution'].some(k=>p[k]!==m.result[k]);
 }))return hold('effect-mismatch');
 // Only audit received, verified rows for this inning. Unrelated innings
 // and future arrivals cannot establish a contradiction in this prefix.
 const received=outcomes.filter(e=>e?.inning===inning&&e.verified===true&&tick(e.receipt)&&e.receipt<=asOf);
 if(received.some(e=>!byId.has(e.target)))return hold('unissued-or-unended-result');
 const records=[];
 for(const m of ended){
   const resolved=resolveFixtureResult({inning,main:{id:m.id,deadline:m.deadline},
     issueAt:m.start,slot:asOf,outcomes,attributions});
   if(resolved===null)return hold('missing-or-conflicting-result');
   if(received.filter(e=>e.target===m.id).some(e=>e.status!==m.result.status||
     e.endedAt!==m.result.t||e.cause!==m.result.cause))return hold('outcome-mismatch');
   // A synthetic claim does not turn the ledger's undetermined into a
   // confirmed responsibility. The two sources stay explicitly separate.
   if(m.result.attribution!=='undetermined'&&resolved.responsibility!=='undetermined'&&
      m.result.attribution!==resolved.responsibility)return hold('responsibility-conflict');
   records.push({id:m.id,status:m.result.status,ledgerResponsibility:m.result.attribution,
     evidenceResponsibility:resolved.responsibility});
 }
 return {kind:'offline-audited',records,authorization:false};
}
