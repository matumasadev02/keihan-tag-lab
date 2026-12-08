// Research-only role-candidate and public projection boundaries.
// No authorization, scheduling, role mutation or real-world location sharing here.
const id=x=>typeof x==="string"&&x.length>0;
const natural=x=>Number.isSafeInteger(x)&&x>=0;
export function roleCandidates({record,completed,model,stop=false}){
 if(!["M0","M1","M2"].includes(model)||typeof stop!=="boolean")throw Error("invalid model");
 if(stop||!record)return {kind:"hold",candidates:[]};
 const {runner,hunters}=record.roles??{},teams=[runner,...(hunters??[])];
 if(teams.length!==3||!teams.every(id)||new Set(teams).size!==3||!completed||Object.keys(completed).length!==3||teams.some(t=>!Object.hasOwn(completed,t)||!natural(completed[t]))||completed[runner]<1)throw Error("invalid history");
 const hit=record.captureTeams;
 if(!Array.isArray(hit)||new Set(hit).size!==hit.length||hit.some(t=>!hunters.includes(t))||(hit.length? !hit.includes(record.captor):record.captor!==null))throw Error("invalid attribution");
 const N=teams.reduce((s,t)=>s+completed[t],0);if(!Number.isSafeInteger(N))throw Error("invalid history");
 const threshold=model==="M0"?0:Math.floor(N/3),eligible=hunters.filter(t=>completed[t]===threshold),candidates=eligible.length?eligible:[...hunters];
 return {kind:"candidate-only",candidates:(model==="M0"&&candidates.includes(record.captor)?[record.captor]:candidates).sort()};
}
// Only explicit, pre-authorized synthetic public data may enter this projection.
// Internal ledger, private observations, action refusals and cooperative communications are never copied.
export function publicProjection({tick,publicPhase,safetyCode=null,publication=null}){
 if(!natural(tick)||!["running","review","ended"].includes(publicPhase)||![null,"safety-stop","external-stop"].includes(safetyCode))throw Error("invalid public frame");
 const out={tick,publicPhase,safetyCode,settlement:null};
 if(publication!==null){
  if(publication.authorized!==true||!natural(publication.at)||!id(publication.inning)||!["capture","cap"].includes(publication.reason))throw Error("invalid publication");
  if(tick>=publication.at)out.settlement={inning:publication.inning,reason:publication.reason};
 }
 return out;
}
