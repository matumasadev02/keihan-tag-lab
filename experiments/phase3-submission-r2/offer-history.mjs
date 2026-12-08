import { pathToFileURL } from 'node:url';
import * as api from '../../engine/adjudication/adjudicate.mjs';
// Offline verification only; no online admission, effects or authority.
export function inspect(api, config, raw, settlement){
  // Only direct normal settlements with no correction candidates are covered by this contract.
  if(settlement.kind!=="settled"||settlement.proof!=="direct"||settlement.ledger.corrections.some(c=>c.inning===config.inning))return {kind:"blocked",offers:[]};
  const {result,adjudication}=settlement;
  const {exact}=api.normalizeLog(config,raw);
  const excluded=new Set(adjudication.audit.map(a=>a.seq));
  const events=exact.filter(e=>e.kind==="offer"&&e.t<result.terminal&&!excluded.has(e.seq));
  const offers=[];
  for(const sub of result.sub){
    const eligible=events.filter(e=>e.target===sub.id);
    const offered=Object.hasOwn(sub,"challengeLength");
    if(eligible.length!==Number(offered)||eligible.some(e=>e.challengeLength!==sub.challengeLength))return {kind:"inconsistent",offers:[]};
    if(offered)offers.push({gen:sub.id,receiptSeq:eligible[0].seq,t:eligible[0].t});
  }
  if(events.length!==offers.length)return {kind:"inconsistent",offers:[]};
  return {kind:"offline-verified",offers};
}

function checks(api){
 const config={inning:"i1",s:0,T:100,W:10,V:5,now:115,closedThrough:110,hard:200,stop:null,runner:"R",hunters:["H"],systemActors:["S"],mainPlan:[]};
 const ev=(seq,t,kind,target,actor="R",extra={})=>({gate:true,inning:"i1",id:`e${seq}`,seq,tick:t,receipt:t,verdict:"verified",resolvedAt:t,kind,target,actor,...extra});
 const request=ev(1,1,"request","g","R",{deadline:10});
 const offer=ev(2,2,"offer","g","S",{deadline:8,challengeLength:50});
 const reject=ev(3,3,"reject","g");
 const settle=(raw,cfg=config,ledger=api.emptyLedger())=>api.settleWithBC({match:"m",revision:"r1",config:cfg,raw,ledger});
 const run=(raw,cfg=config)=>inspect(api,cfg,raw,settle(raw,cfg));
 const names=[];const check=(name,fn)=>{if(!fn())throw Error(name);names.push(name);};
 check("accepted-offer",()=>{const x=run([request,offer,reject]);return x.kind==="offline-verified"&&x.offers.length===1&&x.offers[0].receiptSeq===2;});
 check("no-offer-generation-failure",()=>{const x=run([request,ev(2,2,"generation-failed","g","S")]);return x.kind==="offline-verified"&&x.offers.length===0;});
 check("invalid-offer",()=>{const x=run([request,{...offer,deadline:2}]);return x.kind==="offline-verified"&&x.offers.length===0;});
 check("wrong-actor",()=>{const x=run([request,{...offer,actor:"R"}]);return x.kind==="offline-verified"&&x.offers.length===0;});
 check("duplicate-offer",()=>{const x=run([request,offer,{...offer,seq:3},ev(4,3,"reject","g")]);return x.kind==="offline-verified"&&x.offers.length===1&&x.offers[0].receiptSeq===2;});
 check("second-offer-ineligible",()=>{const x=run([request,offer,ev(3,3,"offer","g","S",{deadline:8,challengeLength:50}),ev(4,4,"reject","g")]);return x.kind==="offline-verified"&&x.offers.length===1;});
 check("same-tick-offer-ineligible",()=>{const x=run([request,{...offer,tick:1,receipt:1,resolvedAt:1}]);return x.kind==="offline-verified"&&x.offers.length===0;});
 check("capture-before-offer",()=>{const raw=[request,ev(2,2,"capture",null,"H"),{...offer,seq:3,tick:3,receipt:3,resolvedAt:3}];const x=run(raw);return x.kind==="offline-verified"&&x.offers.length===0;});
 check("capture-same-tick-offer",()=>{const raw=[request,ev(2,2,"capture",null,"H"),{...offer,seq:3}];const x=run(raw);return x.kind==="offline-verified"&&x.offers.length===0;});
 check("pending-local-end",()=>{const cfg={...config,now:4,closedThrough:4};const s=settle([request,offer,reject],cfg);return s.kind==="pending"&&inspect(api,cfg,[request,offer,reject],s).kind==="blocked";});
 check("unresolved-request",()=>run([{...request,verdict:"pending"},offer,reject]).kind==="blocked");
 check("safety-stop",()=>run([request,offer],{...config,stop:{kind:"safety",tick:3}}).kind==="blocked");
 check("correction-candidate",()=>{const raw=[request,offer,reject],s=settle(raw);const ledger=api.correct(s.ledger,{match:"m",inning:"i1",revision:"r2",supersedes:"r1",reason:"review",evidenceRef:"synthetic",proposedResult:s.result});return inspect(api,config,raw,{...s,ledger}).kind==="blocked";});
 check("mismatch-detected",()=>{const raw=[request,offer,reject],s=settle(raw);return inspect(api,config,[request,{...offer,challengeLength:51},reject],s).kind==="inconsistent";});
 return names;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
 console.log(JSON.stringify(checks(api),null,2));
}
