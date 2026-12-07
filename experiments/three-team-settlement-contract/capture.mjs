// Research-only capture-pool adapter. Inputs must originate in trusted internal services.
const id=x=>typeof x==="string"&&x.length>0;
const natural=x=>Number.isSafeInteger(x)&&x>=0;
const canonical=x=>{
 if(x===null||typeof x==="string"||typeof x==="boolean"||Number.isSafeInteger(x))return JSON.stringify(x);
 if(Array.isArray(x))return "["+x.map(canonical).join(",")+"]";
 if(x&&typeof x==="object"&&Object.getPrototypeOf(x)===Object.prototype)return "{"+Object.keys(x).sort().map(k=>JSON.stringify(k)+":"+canonical(x[k])).join(",")+"}";
 throw Error("noncanonical input");
};
export function emptyCaptureLedger(){return {records:[]};}
export function settleCapturePool({match,inning,revision,roles,policy,source,adjudicationLedger,ledger}){
 if(![match,inning,revision].every(id)||!roles||!id(roles.runner)||!Array.isArray(roles.hunters)||roles.hunters.length!==2||!roles.hunters.every(id)||new Set([roles.runner,...roles.hunters]).size!==3||!Array.isArray(ledger?.records)||!Array.isArray(adjudicationLedger?.settlements)||!Array.isArray(adjudicationLedger?.corrections))throw Error("invalid input");
 const hold=why=>({kind:"review-required",why,ledger,emitted:[]});
 if(source?.kind!=="settled")return hold("not-settled");
 const matches=adjudicationLedger.settlements.filter(x=>x.match===match&&x.inning===inning);
 if(matches.length!==1||matches[0].payload?.revision!==revision||canonical(matches[0].payload.result)!==canonical(source.result))return hold("source-mismatch");
 if(adjudicationLedger.corrections.some(x=>x.match===match&&x.inning===inning))return hold("correction-pending");
 const r=matches[0].payload.result,h=[...roles.hunters].sort(),teams=[roles.runner,...h],hit=Array.isArray(r.captureTeams)?[...r.captureTeams].sort():null;
 if(r.kind!=="normal"||!["capture","cap"].includes(r.reason)||!natural(r.L)||!natural(r.T)||r.T===0||r.L>r.T||!natural(r.terminal)||!hit||new Set(hit).size!==hit.length||hit.some(x=>!h.includes(x))||(r.reason==="capture"?hit.length<1||r.L>=r.T:hit.length!==0||r.L!==r.T))return hold("invalid-result");
 if(!policy||!id(policy.version)||![0,2,3,5].includes(policy.share)||!["attributed","equal"].includes(policy.simultaneous)||!natural(policy.Q)||policy.Q===0||policy.Q%10!==0||policy.Q>Math.floor(Number.MAX_SAFE_INTEGER/10))throw Error("invalid policy");
 // This explicit label selector is an already-recorded research draw, not a new random event.
 if(hit.length===2?![0,1].includes(policy.coin):policy.coin!==null)throw Error("invalid attribution draw");
 const captor=hit.length?hit[hit.length===2?policy.coin:0]:null,allocations=teams.map(team=>({team,points:0}));
 for(const a of allocations){
  if(captor===null||a.team===roles.runner)continue;
  a.points=hit.length===2&&policy.simultaneous==="equal"?policy.Q/2:a.team===captor?policy.Q*(10-policy.share)/10:policy.Q*policy.share/10;
 }
 const awarded=captor===null?0:policy.Q;
 if(!allocations.every(a=>natural(a.points))||allocations.reduce((s,x)=>s+x.points,0)!==awarded)throw Error("capture pool conservation");
 const key=canonical([match,inning]),record={key,match,inning,revision,roles:{runner:roles.runner,hunters:h},policy:{version:policy.version,share:policy.share,simultaneous:policy.simultaneous,Q:policy.Q,coin:policy.coin},sourceResult:r,captureTeams:hit,captor,allocations,awarded,consumed:0};
 const existing=ledger.records.filter(x=>x.key===key);
 if(existing.length>1)return hold("duplicate-ledger-key");
 if(existing.length===1)return canonical(existing[0])===canonical(record)?{kind:"settled",duplicate:true,ledger,emitted:[]} : hold("capture-pool-conflict");
 return {kind:"settled",duplicate:false,ledger:{records:[...ledger.records,record]},emitted:[{key,allocations,awarded}]};
}
