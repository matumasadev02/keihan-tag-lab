// O03/C03 classified-input boundary candidates; no online authorization or delivery.
import * as api from '../../../engine/adjudication/adjudicate.mjs';

function compare(api){
 const checks=[],rows=[];const ck=(name,got,want)=>{if(JSON.stringify(got)!==JSON.stringify(want))throw Error(name+" got "+JSON.stringify(got)+" expected "+JSON.stringify(want));checks.push(name)};
 // A synthetic event prefix, with already authenticated/authorized classifications.
 // No network, private telemetry, trust proof, or local main adjudication is implemented here.
 const plan={id:"m1",kind:"example",condition:"fixed",deadline:4},hunters=["H1","H2"],teams=["R",...hunters],slots=[4,8,12,16,20,24];
 function publicHistory(input,mode="isolated"){
  const out=[];
  for(const t of slots){
   const known=input.events.filter(e=>e.receipt<=t&&e.verified&&e.inning==="i1");
   const terminal=known.filter(e=>e.kind==="end"||e.kind==="safety").map(e=>e.tick);
   // In the comparison the upstream end boundary is authoritative and known before release.
   if(t>=input.endBoundary||terminal.some(x=>t>=x))continue;
   const main=known.filter(e=>e.kind==="main-result"&&e.target===plan.id&&e.tick<=plan.deadline);
   const unique=new Set(main.map(e=>JSON.stringify([e.status,e.responsibility])));
   const knownResult=unique.size===1?main[0]:null;
   const failure=knownResult?.status==="failed"&&knownResult?.responsibility==="player";
   const attrs=input.allowedAttribute&&failure?[input.allowedAttribute]:[];
   const frame=api.publicFrame({tick:t,publicMain:plan,publicPhase:"running"});
   const record={...frame,result:knownResult?.status??"pending",attributes:attrs};
   if(mode==="leaking-control")record.admission=input.privateState.subAccepted;
   out.push({t,recipients:[...hunters],record});
  }
  const safety=input.events.filter(e=>e.kind==="safety"&&e.verified&&e.inning==="i1").map(e=>({t:e.receipt,recipients:teams,record:api.publicFrame({tick:e.receipt,publicMain:null,publicPhase:"safety",safetyNotice:"stop"})}));
  return {out,safety};
 }
 const base={endBoundary:20,allowedAttribute:null,events:[],privateState:{subAccepted:false,subPending:false,balance:0,localMainAt:null}};
 const result={kind:"main-result",inning:"i1",target:"m1",tick:2,receipt:3,verified:true,status:"achieved",responsibility:"undetermined"};
 const late={...result,receipt:9};
 const failure={...result,tick:4,status:"failed",responsibility:"player",receipt:5};
 const end={kind:"end",inning:"i1",tick:20,receipt:21,verified:true};
 const safety={kind:"safety",inning:"i1",tick:7,receipt:7,verified:true};
 const secret={subAccepted:true,subPending:true,balance:5,localMainAt:1};
 const baseResult={...base,events:[result,end]};
 const diff=(input)=>({...input,privateState:secret,events:[...input.events,{kind:"sub-admission",inning:"i1",tick:1,receipt:1,verified:true,status:"accepted"},{kind:"private-balance",inning:"i1",tick:2,receipt:2,verified:true,value:5}]});
 for(const [name,events] of [["success",[result,end]],["late",[late,end]],["unknown",[{...result,verified:false},end]],["failure",[failure,end]],["safety",[result,end,safety]],["conflict",[result,{...result,status:"failed"},end]]]){
  const input={...base,events},x=publicHistory(input),y=publicHistory(diff(input));
  ck("private-prefix-"+name,x,y);rows.push({group:"O03",name,public:x});
 }
 ck("negative-control-detects-leak",JSON.stringify(publicHistory(baseResult,"leaking-control"))!==JSON.stringify(publicHistory(diff(baseResult),"leaking-control")),true);
 ck("early-achievement-time-hidden",publicHistory(baseResult),publicHistory({...baseResult,events:[{...result,tick:3,receipt:4},end]}));
 ck("known-prefix-not-backdated",publicHistory({...base,events:[late,end]}).out.map(x=>x.record.result),["pending","pending","achieved","achieved"]);
 ck("unknown-attribute-not-disclosed",publicHistory({...base,events:[failure,end]}).out.every(x=>!x.record.attributes.length),true);
 ck("approved-synthetic-only",publicHistory({...base,events:[failure,end],allowedAttribute:"example-approved"}).out.map(x=>x.record.attributes),[[],["example-approved"],["example-approved"],["example-approved"]]);
 ck("non-player-no-extra",publicHistory({...base,events:[{...failure,responsibility:"non-player"},end],allowedAttribute:"example-approved"}).out.every(x=>!x.record.attributes.length),true);
 ck("conflicting-results-pending",publicHistory({...base,events:[result,{...result,status:"failed"},end]}).out.every(x=>x.record.result==="pending"),true);
 ck("no-output-at-or-after-end",publicHistory(baseResult).out.map(x=>x.t),[4,8,12,16]);
 ck("same-hunter-output",publicHistory(baseResult).out.every(x=>JSON.stringify(x.recipients)===JSON.stringify(hunters)),true);
 ck("safety-not-slot",publicHistory({...base,endBoundary:7,events:[result,safety]}).safety.map(x=>x.t),[7]);
 ck("known-safety-suppresses-normal-output",publicHistory({...base,events:[result,safety]}).out.map(x=>x.t),[4]);
 // First-stop candidate comparison. Same-station control is deliberately insufficient.
 // A safety request takes precedence; a missing network never proves a capture.
 function first(input,mode){
  if(input.safety)return "local-safety-stop";
  if(input.communication!=="available")return "hold";
  if(input.verified===false||input.facility==="prohibited"||input.encounter==="denied"||input.location==="different")return "invalid";
  if(mode==="same-station")return input.location==="same"?"capture-stop-candidate":"hold";
  return input.verified===true&&input.facility==="permitted"&&input.location==="same"&&input.encounter==="verified"&&input.error==="bounded"&&input.kind==="station"?"capture-stop-candidate":"hold";
 }
 const qualified={safety:false,communication:"available",verified:true,facility:"permitted",location:"same",encounter:"verified",error:"bounded",kind:"station"};
 const fixtures=[["qualified",{},"capture-stop-candidate"],["same-station-no-encounter",{encounter:"unknown"},"hold"],["facility-unknown",{facility:"unknown"},"hold"],["vehicle",{kind:"vehicle"},"hold"],["crossing-error",{error:"crossing"},"hold"],["unverified",{verified:false},"invalid"],["communication-missing",{communication:"missing"},"hold"],["safety-with-missing-network",{communication:"missing",safety:true},"local-safety-stop"],["facility-denied",{facility:"prohibited"},"invalid"],["encounter-denied",{encounter:"denied"},"invalid"]];
 for(const [name,patch,want] of fixtures){
  const input={...qualified,...patch};
  ck("first-stop-"+name,first(input,"qualified"),want);
  rows.push({group:"C03",name,qualified:first(input,"qualified"),control:first(input,"same-station")});
 }
 ck("weak-control-counterexample",first({...qualified,encounter:"unknown"},"same-station"),"capture-stop-candidate");
 const config={inning:"i1",s:0,T:40,W:3,V:2,now:13,closedThrough:11,hard:100,stop:{kind:"capture",tick:8},runner:"R",hunters,systemActors:["S"],mainPlan:[]};
 const report=(seq,t,verdict="verified")=>({gate:true,inning:"i1",id:`r${seq}`,seq,tick:t,receipt:t,verdict,resolvedAt:t,kind:"capture",target:null,actor:"H1"});
 const run=(raw,patch={})=>api.settleWithBC({match:"m",revision:"r1",config:{...config,...patch},raw,ledger:api.emptyLedger()});
 const valid=run([report(1,8)]);
 ck("qualified-stop-confirmation",[valid.kind,valid.result?.terminal,valid.result?.captureTeams],["settled",8,["H1"]]);
 const invalid=run([report(1,8,"invalid"),report(2,9),report(3,10)],{now:45,closedThrough:43});
 ck("invalid-stop-no-rescue",[invalid.kind,invalid.adjudication.cause,invalid.ledger.settlements.length],["review-required","invalid-freeze",0]);
 const localSafety=run([],{stop:{kind:"safety",tick:8}});
 ck("safety-record-no-normal",[localSafety.kind,localSafety.adjudication.cause,localSafety.ledger.settlements.length],["review-required","safety",0]);
 const pending=run([report(1,8)],{now:9,closedThrough:9});
 ck("pending-no-normal",[pending.kind,pending.ledger.settlements.length],["pending",0]);
 return {checks,rows};
}
console.log(JSON.stringify(compare(api),null,2));
