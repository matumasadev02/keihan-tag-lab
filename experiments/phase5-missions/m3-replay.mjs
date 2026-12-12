// Offline M3 replay only. No network, credentials, actual-state lookup or issuance.
import {validateFixtureCatalogue} from './m1-public-pipeline.mjs';
import {proposeVerifiedVisit} from './verified-m2-pipeline.mjs';

const MAX_BYTES=4096, MAX_IDS=64;
const exact=(x,keys)=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&
 Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const tick=x=>Number.isSafeInteger(x)&&x>=0;

// Caller must supply a public, synthetic catalogue. This is not a sanitizer
// for arbitrary IDs or a real provider payload.
export function makeReplayRequest({slot,at,deadline,templates}){
 if(![slot,at,deadline].every(tick)||at>=deadline||
    !Array.isArray(templates)||templates.length>MAX_IDS)throw new TypeError('M3 replay request');
 const ids=templates.map(t=>t.id);
 if(ids.some(id=>typeof id!=='string'||!id.length)||new Set(ids).size!==ids.length)
   throw new TypeError('M3 replay IDs');
 return {schema:'phase5-m3-replay-v1',slot,at,deadline,candidateIds:ids.sort()};
}

function decode(response,allowed){
 if(!exact(response,['status','text']))return {status:'invalid'};
 if(['unavailable','cost-limit'].includes(response.status)&&response.text===null)
   return {status:response.status};
 if(response.status!=='ok'||typeof response.text!=='string'||
    Buffer.byteLength(response.text,'utf8')>MAX_BYTES)return {status:'invalid'};
 let v;
 try{v=JSON.parse(response.text)}catch{return {status:'invalid'}}
 if(!exact(v,['candidateIds'])||!Array.isArray(v.candidateIds)||
    v.candidateIds.length>MAX_IDS||new Set(v.candidateIds).size!==v.candidateIds.length||
    v.candidateIds.some(id=>typeof id!=='string'||!allowed.includes(id)))return {status:'invalid'};
 return {status:'accepted',ids:v.candidateIds};
}

// Exactly one call to the same verifier as M2. Invalid transport/format
// selects the original catalogue; a valid empty or infeasible list is not
// retried. Internal diagnostics are not a public payload.
export function replayM3(input,response){
 validateFixtureCatalogue(input);
 const request=makeReplayRequest(input);
 const decoded=decode(response,request.candidateIds);
 const templates=decoded.status==='accepted'?
   input.templates.filter(t=>decoded.ids.includes(t.id)):input.templates;
 const result=proposeVerifiedVisit({...input,templates});
 return {request,replayStatus:decoded.status,result};
}
