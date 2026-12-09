// M03/M04 synthetic resource candidates; not an adopted price or online ledger.
function compare(){
 const checks=[],rows=[];const ck=(name,got,want)=>{if(JSON.stringify(got)!==JSON.stringify(want))throw Error(name+":"+JSON.stringify(got));checks.push(name)};
 // Candidate prices only. Duration differences are synthetic seconds, not adopted points.
 const whole=ds=>ds.some(x=>x===null)?null:Math.max(0,ds.reduce((a,b)=>a+b,0));
 const atomic=ds=>ds.some(x=>x===null)?null:ds.reduce((a,b)=>a+Math.max(0,b),0);
 const round=x=>x===null?null:Math.ceil(x/60);
 const original=[-60,120],split=[[-60],[120]],refined=[-60,60,60];
 ck("whole-declaration",whole(original),60);
 ck("redeclare-at-stop",split.map(whole).reduce((a,b)=>a+b,0),120);
 ck("atomic-partition",atomic(original),atomic(split.flat()));
 ck("same-sign-refinement",atomic(refined),atomic(original));
 ck("mixed-sign-refinement-counterexample",atomic([-120,60,120]),180);
 ck("same-net-but-refined",whole([-120,60,120]),whole([60]));
 ck("round-once",round(whole([20,20])),1);
 ck("round-per-piece-counterexample",[20,20].map(x=>round(whole([x]))).reduce((a,b)=>a+b,0),2);
 ck("unknown-not-zero",whole([120,null]),null);
 ck("unknown-atomic",atomic([120,null]),null);
 // A declared trip is immutable; this candidate cancels only a verified interruption before a replacement.
 // Do not infer attribution or price from a transport incident. A hold has no automatic settlement.
 function replay(events,{enabled,carry,roleGrant}){
  let balance=enabled?3:0,held=0,spent=0,issued=balance,retired=0,trip=null,stopped=false,role="R",out=[];
  const seen=new Map();const cap=6;
  for(const e of events){
   const sig=JSON.stringify(e);if(seen.has(e.id)){out.push(seen.get(e.id)===sig?"retry":"conflict");continue;}seen.set(e.id,sig);
   if(e.kind==="safe-exit"){stopped=true;out.push("exit-allowed");continue;}
   if(!enabled){
    if(e.kind==="resource-purchase")out.push("disabled");
    else if(e.kind==="start")out.push(stopped?"hold":"no-resource-effect");
    else out.push("no-resource-effect");
    continue;
   }
   if(e.kind==="start"){
    if(stopped||trip){out.push("hold");continue;}
    const price=e.free?0:round(whole(e.delta));
    if(price===null||price>balance){out.push("hold");continue;}
    balance-=price;held=price;trip=e.trip;out.push("reserved");continue;
   }
   if(e.kind==="segment"){out.push(trip===e.trip?"record-only":"hold");continue;}
   if(e.kind==="replace"){out.push(trip?"hold":"new-plan-required");continue;}
   if(e.kind==="end"&&trip===e.trip){
    if(e.responsibility==="unknown"){out.push("hold");continue;}
    if(e.reason==="traffic"&&e.responsibility==="non-player"){balance+=held;out.push("released");}
    else if(e.reason==="complete"){spent+=held;out.push("consumed");}
    else {out.push("hold");continue;}
    held=0;trip=null;continue;
   }
   if(e.kind==="correction-pending"){out.push("audit-only");continue;}
   if(e.kind==="role"){
    if(trip||stopped){out.push("hold");continue;}
    role=e.role;
    if(!carry){retired+=balance;balance=0;}
    const grant=Math.min(roleGrant[role],cap-balance);
    issued+=grant;balance+=grant;out.push("role-candidate");continue;
   }
   if(e.kind==="resource-purchase"){out.push("not-modeled");continue;}
   out.push("hold");
  }
  if(balance+held+spent+retired!==issued||balance+held>cap||balance<0)throw Error("conservation");
  return {balance,held,spent,issued,retired,trip,stopped,role,out};
 }
 const policy={enabled:true,carry:true,roleGrant:{R:3,H:1}}, off={...policy,enabled:false};
 const start={id:"start",kind:"start",trip:"a",delta:original},segment={id:"seg",kind:"segment",trip:"a"},traffic={id:"traffic",kind:"end",trip:"a",reason:"traffic",responsibility:"non-player"},unknown={...traffic,id:"unknown",responsibility:"unknown"},replacement={id:"replace",kind:"replace"},next={id:"next",kind:"start",trip:"b",delta:[120]},end={id:"end",kind:"end",trip:"b",reason:"complete",responsibility:"player"},role={id:"role",kind:"role",role:"H"},correction={id:"correct",kind:"correction-pending"},safe={id:"safe",kind:"safe-exit"},purchase={id:"purchase",kind:"resource-purchase"};
 ck("no-reprice-record-split",replay([start,segment,segment],policy).held,1);
 ck("replace-blocked-while-held",replay([start,replacement],policy).out,["reserved","hold"]);
 ck("unknown-hold",replay([start,unknown,next,role],policy).out,["reserved","hold","hold","hold"]);
 ck("traffic-release-before-new-plan",replay([start,traffic,replacement,next,end],policy).out,["reserved","released","new-plan-required","reserved","consumed"]);
 ck("same-id-conflict-preserves-hold",replay([start,unknown,{...traffic,id:unknown.id}],policy).out,["reserved","hold","conflict"]);
 ck("traffic-release-retry",replay([start,traffic,traffic],policy).balance,3);
 ck("pending-correction-no-effect",replay([start,correction],policy).held,1);
 ck("role-carry",replay([role],policy).balance,4);
 ck("role-reset",replay([role],{...policy,carry:false}).balance,1);
 ck("role-reset-retired",replay([role],{...policy,carry:false}).retired,3);
 ck("role-during-hold",replay([start,role],policy).out,["reserved","hold"]);
 ck("role-grant-cap",replay([role,{...role,id:"role2",role:"R"}],policy).balance,6);
 ck("safety-with-reservation",replay([start,safe],policy).out,["reserved","exit-allowed"]);
 ck("safety-blocks-new-charge",replay([safe,start],policy).out,["exit-allowed","hold"]);
 ck("disabled-purchase",replay([purchase],off).out,["disabled"]);
 for(const carry of [true,false])for(const roleGrant of [{R:3,H:1},{R:0,H:6}]){
  const events=[start,segment,replacement,unknown,traffic,next,end,role,correction,purchase,safe];
  const enabled=replay(events,{enabled:true,carry,roleGrant}),disabled=replay(events,{enabled:false,carry,roleGrant});
  const expected=carry?(roleGrant.H===1?[2,0,2,4,0]:[6,0,2,8,0]):(roleGrant.H===1?[1,0,2,4,1]:[6,0,2,9,1]);
  ck(`enabled-trace-${carry}-${roleGrant.R}`,enabled.out,["reserved","record-only","hold","hold","released","reserved","consumed","role-candidate","audit-only","not-modeled","exit-allowed"]);
  ck(`enabled-state-${carry}-${roleGrant.R}`,[enabled.balance,enabled.held,enabled.spent,enabled.issued,enabled.retired],expected);
  ck(`enabled-role-${carry}-${roleGrant.R}`,[enabled.role,enabled.trip,enabled.stopped],["H",null,true]);
  ck(`disabled-zero-${carry}-${roleGrant.R}`,[disabled.balance,disabled.held,disabled.spent,disabled.issued,disabled.retired],[0,0,0,0,0]);
  ck(`disabled-exit-${carry}-${roleGrant.R}`,disabled.out.at(-1),"exit-allowed");
  rows.push({carry,roleGrant,enabled,disabled});
 }
 return {checks,rows};
}
console.log(JSON.stringify(compare(),null,2));
