// Research-only contract checks, not adopted rules.
import * as api from '../../../engine/adjudication/adjudicate.mjs';
function capture(api){
 function classify(x,mode){
  if(x.safety)return "exception";
  if(!["station-only","encounter"].includes(mode))throw Error("mode");
  if(x.communication!=="available"||x.evidence==="unknown")return "pending";
  if(x.facility==="prohibited"||x.evidence==="conflict"||x.location==="different"||x.encounter==="denied")return "invalid";
  if(x.facility!=="permitted"||x.location!=="same"||x.error!=="bounded")return "pending";
  if(!["station","vehicle","outside"].includes(x.kind))return "pending";
  if(mode==="station-only")return x.kind==="station"?"candidate":"pending";
  return x.encounter==="verified"?"candidate":"pending";
 }
 const base={kind:"station",location:"same",facility:"permitted",communication:"available",evidence:"verified",encounter:"verified",error:"bounded",safety:false};
 const variants=[["station",{}],["vehicle",{kind:"vehicle"}],["outside",{kind:"outside"}],["unknown-kind",{kind:"unknown"}],["unknown-facility",{facility:"unknown"}],["prohibited",{facility:"prohibited"}],["other-place",{location:"different"}],["crossing-error",{error:"crossing"}],["unknown-encounter",{encounter:"unknown"}],["denied-encounter",{encounter:"denied"}],["conflict",{evidence:"conflict"}],["missing",{communication:"missing"}],["safety",{safety:true,communication:"missing"}]];
 const rows=variants.map(([id,p])=>({id,station:classify({...base,...p},"station-only"),encounter:classify({...base,...p},"encounter")}));
 const checks=[];const ck=(n,v)=>{if(!v)throw Error(n);checks.push(n);};
 ck("mode-validation",(()=>{try{classify(base,"typo");return false}catch(e){return e.message==="mode"}})());ck("station",rows[0].encounter==="candidate");ck("nonstation-only",rows.slice(1,3).every(x=>x.station==="pending"&&x.encounter==="candidate"));ck("uncertain",rows[7].encounter==="pending"&&rows[8].encounter==="pending");ck("safety",rows.at(-1).encounter==="exception");ck("denied",rows[9].encounter==="invalid");
 // Coarse labels can agree across a barrier or refer to the wrong service.
 const identityCases=[
  ["same-station-separated-by-gate",{reportedStation:"A",reportedArea:"gate 1",actualArea:"gate 2"},{encounter:"denied"},"invalid"],
  ["same-station-separate-platforms",{reportedStation:"A",reportedArea:"platform 1",possibleAreas:["platform 1","platform 2"]},{encounter:"unknown",error:"crossing"},"pending"],
  ["wrong-train-identity",{reportedStation:"A",reportedService:"local 1",actualService:"local 2"},{kind:"vehicle",evidence:"conflict"},"invalid"],
 ];
 const separatePlaces=identityCases.map(([id,example,classification,expected])=>{
  const input={...base,...classification};
  const observed=classify(input,"encounter");
  ck(id,observed===expected);
  return {id,example,input,observed,expected};
 });
 const config={inning:"i1",s:0,T:100,W:10,V:5,now:115,closedThrough:110,hard:200,stop:null,runner:"R",hunters:["H1","H2"],systemActors:["S"],mainPlan:[]};
 const ev=(seq,t,actor,extra={})=>({gate:true,inning:"i1",id:`e${seq}`,seq,tick:t,receipt:t,verdict:"verified",resolvedAt:t,kind:"capture",target:null,actor,...extra});
 function settle(raw,cfg=config,ledger=api.emptyLedger()){return api.settleWithBC({match:"m1",revision:"v1",config:cfg,raw,ledger});}
 const one=settle([ev(1,50,"H1")]),both=settle([ev(1,50,"H1"),ev(2,50,"H2")]);
 const repeat=settle([ev(1,50,"H1"),{...ev(1,50,"H1"),seq:2}],config);
 const pending=settle([ev(1,50,"H1")],{...config,now:51,closedThrough:51});
 const exception=settle([ev(1,50,"H1")],{...config,stop:{tick:40,kind:"safety"}});
 const late=settle([ev(1,50,"H1"),ev(2,51,"H2")]);
 function allocation(x){if(x.kind!=="settled")return null;const teams=x.result.captureTeams;if(!teams.length)return [];return teams.map(team=>({team,fraction:1/teams.length}));}
 ck("single-allocation",JSON.stringify(allocation(one))===JSON.stringify([{team:"H1",fraction:1}]));
 ck("simultaneous-allocation",JSON.stringify(allocation(both))===JSON.stringify([{team:"H1",fraction:.5},{team:"H2",fraction:.5}]));
 ck("repeat",JSON.stringify(allocation(repeat))===JSON.stringify(allocation(one)));
 ck("later-not-simultaneous",JSON.stringify(allocation(late))===JSON.stringify(allocation(one)));
 ck("pending-no-allocation",pending.kind==="pending"&&allocation(pending)===null&&pending.emitted.length===0);
 ck("safety-no-allocation",exception.kind==="review-required"&&allocation(exception)===null&&exception.emitted.length===0);
 const retry=settle([ev(1,50,"H1"),ev(2,50,"H2")],config,both.ledger);
 ck("settlement-retry",retry.kind==="settled"&&retry.emitted.length===0&&JSON.stringify(allocation(retry))===JSON.stringify(allocation(both)));
 return {checks,rows,separatePlaces,settlements:[["one",one],["both",both],["repeat",repeat],["late",late],["pending",pending],["exception",exception],["retry",retry]].map(([id,x])=>({id,kind:x.kind,allocation:allocation(x),emitted:x.emitted.length}))};
}
console.log(JSON.stringify(capture(api),null,2));
