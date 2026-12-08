// Research-only contract checks, not adopted rules.
import * as api from '../../../engine/adjudication/adjudicate.mjs';
function clock(api){
 const checks=[];const ck=(n,v)=>{if(!v)throw Error(n);checks.push(n);};
 function reserve({now,deadline,fixed,buffer,slots,previous}){
  if(!["initial","settled","pending","review-required","exception"].includes(previous)||![2,3].includes(slots.length)||!slots.every(x=>[x.T,x.h0,x.W,x.V].every(Number.isSafeInteger)&&x.T>0&&x.h0>=0&&x.W>=0&&x.V>=0))throw Error("config");
  const R=api.remaining(now,deadline,fixed,buffer),need=slots.reduce((s,x)=>s+x.T+x.h0+x.W+x.V,0);
  return {R,need,allowed:["initial","settled"].includes(previous)&&R>=need};
 }
 const rows=[];for(const teams of [2,3])for(const T of [60,100])for(const variant of ["equal","different"])for(const previous of ["initial","settled","pending","review-required","exception"])for(const offset of [-1,0,1]){
  const slots=Array.from({length:teams},(_,i)=>({T:T+(variant==="different"?i*5:0),h0:5+i*(variant==="different"?2:0),W:2,V:1}));
  const need=slots.reduce((s,x)=>s+x.T+x.h0+x.W+x.V,0),now=20,fixed=7,buffer=3,deadline=now+fixed+buffer+need+offset;
  const v=reserve({now,deadline,fixed,buffer,slots,previous});
  if(v.allowed!==(["initial","settled"].includes(previous)&&offset>=0))throw Error("boundary");
  if(teams===2&&variant==="equal"&&previous==="settled"&&v.allowed!==api.canReservePair(now,deadline,fixed,buffer,T,5,2,1))throw Error("D020 parity");
  rows.push({teams,T,variant,previous,offset,...v});
 }
 const cfg={inning:"i1",s:0,T:100,W:10,V:5,now:115,closedThrough:110,hard:200,stop:null,runner:"R",hunters:["H1"],systemActors:["S"],mainPlan:[]};
 const raw=[{gate:true,inning:"i1",id:"e1",seq:1,tick:50,receipt:50,verdict:"verified",resolvedAt:50,kind:"capture",target:null,actor:"H1"}];
 const run=(config,events=raw)=>api.settleWithBC({match:"m",revision:"v1",config,raw:events,ledger:api.emptyLedger()});
 const states=[["normal-capture",run(cfg)],["normal-cap",run(cfg,[])],["pending",run({...cfg,now:51,closedThrough:51})],["hard-exception",run({...cfg,hard:45})],["safety-exception",run({...cfg,stop:{tick:40,kind:"safety"}})]];
 const slots=[{T:60,h0:5,W:2,V:1},{T:65,h0:7,W:2,V:1}];
 const transitions=states.map(([id,x])=>({id,kind:x.kind,allowed:reserve({now:115,deadline:400,fixed:7,buffer:3,slots,previous:x.kind}).allowed}));
 ck("grid-count",rows.length===120);ck("equal-reservation",rows.filter(x=>x.variant==="equal"&&x.teams===2).length===30);ck("normal-capture",transitions[0].kind==="settled"&&transitions[0].allowed);ck("normal-cap",transitions[1].kind==="settled"&&transitions[1].allowed);ck("pending",transitions[2].kind==="pending"&&!transitions[2].allowed);ck("hard",transitions[3].kind==="review-required"&&!transitions[3].allowed);ck("safety",transitions[4].kind==="review-required"&&!transitions[4].allowed);
 ck("clock-no-rollback",api.remaining(116,400,7,3)===api.remaining(115,400,7,3)-1);
 ck("invalid-slots",(()=>{try{reserve({now:0,deadline:100,fixed:0,buffer:0,slots:[{T:0,h0:1,W:1,V:1}],previous:"settled"});return false}catch(e){return e.message==="config"}})());
 return {checks,rows,transitions,summary:{settings:rows.length,allowed:rows.filter(x=>x.allowed).length,denied:rows.filter(x=>!x.allowed).length}};
}
console.log(JSON.stringify(clock(api),null,2));
