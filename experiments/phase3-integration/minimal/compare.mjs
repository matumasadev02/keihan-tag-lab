// Research-only minimal G7 fixtures; no production integration or operational authorization.
import * as api from '../../../engine/adjudication/adjudicate.mjs';
function integration(api){
 const checks=[],ck=(n,v)=>{if(!v)throw Error(n);checks.push(n);};
 const rows=[],logs=[];
 for(const n of [2,3]){
  const teams=Array.from({length:n},(_,i)=>`T${i+1}`),runner=teams[0],hunters=teams.slice(1);
  const cfg={inning:`i${n}`,s:0,T:100,W:10,V:5,now:115,closedThrough:110,hard:200,stop:null,runner,hunters,systemActors:["S"],mainPlan:[{id:"m1",start:0,deadline:40}]};
  const ev=(seq,t,kind,target,actor,extra={})=>({gate:true,inning:cfg.inning,id:`e${seq}`,seq,tick:t,receipt:t,verdict:"verified",resolvedAt:t,kind,target,actor,...extra});
  const raw=[ev(1,20,"main-achieve","m1",runner),ev(2,50,"capture",null,hunters[0])];
  const call=(raw,config=cfg,ledger=api.emptyLedger())=>api.settleWithBC({match:`m${n}`,revision:"v1",config,raw,ledger});
  const capture=call(raw),cap=call([]),pending=call(raw,{...cfg,now:51,closedThrough:51}),resolved=call(raw,cfg,pending.ledger),safe=call(raw,{...cfg,stop:{tick:45,kind:"safety"}});
  const cases=[["capture",capture,raw,cfg],["cap",cap,[],cfg],["pending",pending,raw,{...cfg,now:51,closedThrough:51}],["resolved",resolved,raw,cfg],["safety",safe,raw,{...cfg,stop:{tick:45,kind:"safety"}}]];
  ck(`${n}-capture`,capture.kind==="settled"&&capture.result.reason==="capture"&&capture.result.L===50&&capture.result.captureTeams.join()===hunters[0]&&capture.emitted.length===1);
  ck(`${n}-cap`,cap.kind==="settled"&&cap.result.reason==="cap"&&cap.result.L===100&&cap.result.captureTeams.length===0&&cap.emitted.length===1);
  ck(`${n}-pending`,pending.kind==="pending"&&pending.emitted.length===0&&pending.ledger.settlements.length===0);
  ck(`${n}-resolved`,JSON.stringify(resolved.result)===JSON.stringify(capture.result)&&JSON.stringify(resolved.emitted)===JSON.stringify(capture.emitted));
  ck(`${n}-safety`,safe.kind==="review-required"&&safe.emitted.length===0&&safe.ledger.settlements.length===0);
  if(n===3){const both=[...raw,ev(3,50,"capture",null,hunters[1])],sim=call(both);ck("simultaneous",sim.kind==="settled"&&sim.result.captureTeams.join()===hunters.join());cases.push(["simultaneous",sim,both,cfg]);}
  for(const [id,x,input,config] of cases){
   const settled=x.kind==="settled",share=settled?x.result.captureTeams.map(team=>({team,fraction:1/x.result.captureTeams.length})):null;
   const newFullUnitReservationCandidate=settled&&api.remaining(config.now,400,7,3)>=n*(100+5+10+5);
   // A local normal result is not a complete match rank or authorization to start.
   const row={teams:n,id,kind:x.kind,emitted:x.emitted.length,terminal:settled?x.result.terminal:null,share,newFullUnitReservationCandidate,matchRank:null};
   rows.push(row);logs.push({settings:"synthetic-v1",id,teams,config,raw:input,expected:row});
  }
 }
 const pair=[{pairId:"p",inning:"a",kind:"normal",runner:"A",hunter:"B",L:50,T:100},{pairId:"p",inning:"b",kind:"normal",runner:"B",hunter:"A",L:100,T:100}];
 ck("pair-ranking",api.comparePairs(pair,["A","B"])==="B");
 ck("incomplete-pair",api.comparePairs(pair.slice(0,1),["A","B"])===null);
 // Separate fixtures for integration boundaries; neither is an operational authorization.
 function exit({balance,safety}){return {safetyNotice:safety?"stop":null,exitAllowed:safety||balance>0};}
 ck("zero-balance-safety",exit({balance:0,safety:true}).exitAllowed);
 const publicInput={tick:4,publicMain:{id:"m1",kind:"example",condition:"fixed",deadline:40},publicPhase:"running"};
 const x=api.publicFrame({...publicInput,privateSub:"accepted",balance:4,recipient:"H1"}),y=api.publicFrame({...publicInput,privateSub:null,balance:0,recipient:"H2"});
 ck("private-pair",JSON.stringify(x)===JSON.stringify(y));
 ck("no-rank-for-local",rows.every(x=>x.matchRank===null));
 ck("no-new-unit-unsettled",rows.filter(x=>x.kind!=="settled").every(x=>!x.newFullUnitReservationCandidate));
 ck("reservation-boundary",rows.every(x=>x.newFullUnitReservationCandidate===(x.teams===2&&x.kind==="settled")));
 ck("share-conservation",rows.filter(x=>x.share?.length).every(x=>x.share.reduce((s,y)=>s+y.fraction,0)===1));
 return {checks,rows,logs,extra:{pair,rank:api.comparePairs(pair,["A","B"]),safeExit:exit({balance:0,safety:true}),publicPair:[x,y]}};
}
console.log(JSON.stringify(integration(api),null,2));
