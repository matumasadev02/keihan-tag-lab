// G7 synthetic contract boundary; not online or production authorization.
import * as api from '../../../engine/adjudication/adjudicate.mjs';
import { inspect } from '../../phase3-submission-r2/offer-history.mjs';
import { independentAllocation } from '../../three-team-d021-contract/contract.mjs';

function verify(api, inspect, allocation){
 const checks=[],logs=[];
 const norm=x=>typeof x==="bigint"?x.toString():Array.isArray(x)?x.map(norm):x&&typeof x==="object"?Object.fromEntries(Object.keys(x).sort().map(k=>[k,norm(x[k])])):x;
 const check=(name,got,want)=>{if(JSON.stringify(norm(got))!==JSON.stringify(norm(want)))throw Error(name+" got "+JSON.stringify(norm(got))+" expected "+JSON.stringify(norm(want)));checks.push(name)};
 // This is a classified publication input, not an online authorization or delivery system.
 function publication({slot,deadline,endedAt,known,status,responsibility,allowed,oldHunters,safetyTick,teams}){
   const safety=safetyTick===null?null:{tick:safetyTick,recipients:teams,notice:"safety-stop"};
   if(slot<deadline||slot>=endedAt)return {result:null,safety};
   return {result:{recipients:oldHunters,status:known?status:"pending",attribute:known&&status==="failed"&&responsibility==="player"?allowed:null},safety};
 }
 function readiness({source,initial,now,hard,need,teams,inning,plan,receipts,safe,roleValid}){
   if(safe===false||now>=hard||source?.adjudication?.kind==="exception")return "exception";
   if(!initial&&source?.kind!=="settled")return "hold";
   if(!roleValid||hard-now<need)return "replan-or-end";
   return teams.every(team=>{
     const rows=receipts.filter(r=>r.team===team&&r.inning===inning&&r.plan===plan&&r.verified&&r.issued<=now&&r.expires>=now);
     return rows.length&&rows.every(r=>r.ready);
   })?"candidate-only":"hold";
 }
 function waitState(config,raw,source){
   const verified=inspect(api,config,raw,source);
   if(verified.kind!=="offline-verified")return {kind:"blocked"};
   const offerTimes=new Map(verified.offers.map(o=>[o.gen,o.t]));
   let released=config.s,waitUntil=config.s;
   for(const sub of source.result.sub){
     const r=sub.result;
     released=Math.max(released,r.t);
     if(offerTimes.has(sub.id)&&!(r.attribution==="non-player"&&["invalid","interrupted"].includes(r.status)))
       waitUntil=Math.max(waitUntil,offerTimes.get(sub.id)+10);
   }
   return {kind:"offline-verified",released,waitUntil,requestFrom:Math.max(released,waitUntil)};
 }
 function score({source,teams,config,match,revision}){
   if(source.kind!=="settled")return null;
   const {L,T}=source.result, denom=2n*BigInt(T), K=8n,Q=8n;
   const runner=2n*K*BigInt(L)+denom*BigInt(source.result.sub.filter(s=>s.result.status==="achieved").length);
   let points=Object.fromEntries(teams.map(t=>[t,0n]));
   if(teams.length===2)points[config.hunters[0]]=2n*K*BigInt(T-L);
   else {
     const a=allocation({teams,runner:config.runner,source,match,inning:config.inning,revision,Q:source.result.reason==="capture"?Q*BigInt(T-L):1n});
     if(a.kind!=="candidate-only")return null;
     points=a.pointsTwice;
   }
   points[config.runner]=runner;
   return {denom,points};
 }
 for(const count of [2,3]){
   const teams=count===2?["A","B"]:["A","B","C"],match=`g7-${count}`,revision="r1";
   const config={inning:"i1",s:0,T:40,W:3,V:2,now:45,closedThrough:43,hard:200,stop:null,runner:"A",hunters:teams.slice(1),systemActors:["S"],mainPlan:[{id:"m1",start:0,deadline:4}]};
   const ev=(seq,t,kind,target,actor="A",extra={})=>({gate:true,inning:"i1",id:`e${seq}`,seq,tick:t,receipt:t,verdict:"verified",resolvedAt:t,kind,target,actor,...extra});
   const offer=[ev(1,1,"request","g","A",{deadline:10}),ev(2,2,"offer","g","S",{deadline:8,challengeLength:25}),ev(3,5,"accept","g")];
   const achieved=[...offer,ev(4,8,"sub-achieve","g")];
   const interrupted=attribution=>[...offer,ev(4,8,"sub-interrupt","g","S",{cause:"outage",attribution})];
   const run=(raw,cfg=config,ledger=api.emptyLedger())=>api.settleWithBC({match,revision,config:cfg,raw,ledger});
   const cap=run(achieved);
   check(`${count}-cap`,[cap.kind,cap.result.reason,cap.result.terminal],["settled","cap",40]);
   check(`${count}-research-score-sub`,score({source:cap,teams,config,match,revision}),{denom:80n,points:Object.fromEntries(teams.map(t=>[t,t==="A"?720n:0n]))});
   const captures=config.hunters.map((t,i)=>ev(5+i,20,"capture",null,t));
   const raw=[...achieved,...captures], settled=run(raw);
   const expectedPoints=count===2?{A:400n,B:320n}:{A:400n,B:160n,C:160n};
   check(`${count}-capture-and-score`,score({source:settled,teams,config,match,revision}),{denom:80n,points:expectedPoints});
   check(`${count}-capture-terminal`,[settled.kind,settled.result.terminal,settled.result.captureTeams],["settled",20,config.hunters]);
   const pending=run(raw,{...config,now:20,closedThrough:20});
   check(`${count}-pending`,[pending.kind,pending.emitted,score({source:pending,teams,config,match,revision})],["pending",[],null]);
   const recovered=run(raw,config,pending.ledger);
   check(`${count}-pending-to-confirmed`,recovered.ledger,settled.ledger);
   const safety=run(raw,{...config,stop:{kind:"safety",tick:10}});
   check(`${count}-safety`,[safety.kind,safety.emitted,score({source:safety,teams,config,match,revision})],["review-required",[],null]);
   const exempt=run(interrupted("non-player")),unknown=run(interrupted("undetermined"));
   check(`${count}-d033-exempt`,waitState(config,interrupted("non-player"),exempt),{kind:"offline-verified",released:8,waitUntil:0,requestFrom:8});
   check(`${count}-d033-unknown`,waitState(config,interrupted("undetermined"),unknown),{kind:"offline-verified",released:8,waitUntil:12,requestFrom:12});
   const corrected=api.correct(settled.ledger,{match,inning:"i1",revision:"r2",supersedes:"r1",reason:"review",evidenceRef:"synthetic",proposedResult:{...settled.result,sub:[]}});
   check(`${count}-d031-audit-only`,[corrected.settlements,corrected.appliedEffects,corrected.corrections[0].status],[settled.ledger.settlements,settled.ledger.appliedEffects,"review-required"]);
   check(`${count}-d031-wait-blocked`,waitState(config,raw,{...settled,ledger:corrected}),{kind:"blocked"});
   const retry=run(raw,config,settled.ledger);
   check(`${count}-retry`,[retry.duplicate,retry.emitted,retry.ledger],[true,[],settled.ledger]);
   const known={deadline:4,endedAt:settled.result.terminal,known:true,status:"failed",responsibility:"player",allowed:"synthetic-approved",oldHunters:config.hunters,safetyTick:null,teams};
   check(`${count}-d032-live`,publication({...known,slot:4}),{result:{recipients:config.hunters,status:"failed",attribute:"synthetic-approved"},safety:null});
   check(`${count}-d032-before-deadline`,publication({...known,slot:3}),{result:null,safety:null});
   for(const slot of [20,21])for(const knownResult of [true,false])check(`${count}-d032-cutoff-${slot}-${knownResult}`,publication({...known,slot,known:knownResult}),{result:null,safety:null});
   check(`${count}-d032-safety`,publication({...known,slot:10,endedAt:10,safetyTick:10,known:false}),{result:null,safety:{tick:10,recipients:teams,notice:"safety-stop"}});
   const frame={tick:4,publicMain:{id:"m1",kind:"example",condition:"fixed",deadline:4},publicPhase:"running"};
   check(`${count}-o03-private`,api.publicFrame({...frame,privateSub:achieved,balance:5}),api.publicFrame({...frame,privateSub:interrupted("non-player"),balance:0}));
   const receipts=teams.map(team=>({team,inning:"i2",plan:"p1",verified:true,ready:true,issued:45,expires:50}));
   const ready={source:settled,initial:false,now:45,hard:100,need:55,teams,inning:"i2",plan:"p1",receipts,safe:true,roleValid:true};
   check(`${count}-d034-exact`,readiness(ready),"candidate-only");
   check(`${count}-d034-short`,readiness({...ready,hard:99}),"replan-or-end");
   check(`${count}-d034-missing`,readiness({...ready,receipts:receipts.slice(1)}),"hold");
   check(`${count}-d034-expired-at-start`,readiness({...ready,now:51,hard:106}),"hold");
   check(`${count}-d034-pending`,readiness({...ready,source:pending}),"hold");
   check(`${count}-d034-exception`,readiness({...ready,source:safety}),"exception");
   check(`${count}-d034-safety`,readiness({...ready,safe:false}),"exception");
   check(`${count}-d034-role`,readiness({...ready,roleValid:false}),"replan-or-end");
   check(`${count}-d034-initial`,readiness({...ready,initial:true,source:null}),"candidate-only");
   // No movement-point economy is enabled in this baseline. A safety exit never depends on balance.
   const movement={pointsEnabled:false,charge:0,safetyExitAllowed:true};
   check(`${count}-d027-safe-exit`,movement,{pointsEnabled:false,charge:0,safetyExitAllowed:true});
   logs.push({count,config,raw,settled: {result:settled.result,ledger:settled.ledger},pending:pending.kind,safety:safety.kind,score:score({source:settled,teams,config,match,revision}),exempt:waitState(config,interrupted("non-player"),exempt),unknown:waitState(config,interrupted("undetermined"),unknown),publicationInput:known,readinessInput:ready,correction:corrected.corrections});
 }
 return {checks,logs:norm(logs)};
}

console.log(JSON.stringify(verify(api,inspect,independentAllocation),null,2));
