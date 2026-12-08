// Synthetic review contract, not D020 adjudication or an operational stop protocol.
function compare(){
 function replay(events){
  let stopped=false,closed=false,pending=new Set(),seen=new Map(),history=[];
  for(const e of events){
   const sig=JSON.stringify(e);if(seen.has(e.id)){history.push(seen.get(e.id)===sig?"retry":"conflict");continue;}seen.set(e.id,sig);
   if(e.kind==="safety"){stopped=true;history.push("safety-stop");continue;}
   if(e.kind==="capture-report"){if(stopped||closed){history.push("audit-only");continue;}if(e.evidence==="verified"){pending.add(e.id);history.push("verified-candidate");}else if(e.evidence==="unknown"){pending.add(e.id);history.push("evidence-pending");}else history.push("invalid");continue;}
   if(e.kind==="close"){closed=true;history.push("closed-for-review");continue;}
   if(e.kind==="resume-request"){history.push(stopped||closed||pending.size?"no-auto-resume":"no-stop");continue;}
   if(e.kind==="resolve"){if(pending.has(e.target)){pending.delete(e.target);history.push("resolution-recorded");}else history.push("audit-only");continue;}
   throw Error("kind");
  }return {stopped,closed,pending:[...pending],history,normalRestart:false};
 }
 const a={id:"a",kind:"capture-report",evidence:"unknown"},s={id:"s",kind:"safety"},q={id:"q",kind:"resume-request"},v={id:"v",kind:"resolve",target:"a"};
 const checks=[];const ck=(n,b)=>{if(!b)throw Error(n);checks.push(n);};
 ck("unknown-not-safety",!replay([a]).stopped&&replay([a]).pending.length===1);
 ck("retry-no-extra-pending",replay([a,a]).pending.length===1);
 ck("conflict",replay([a,{...a,evidence:"verified"}]).history[1]==="conflict");
 ck("safety-immediate",replay([a,s]).stopped);
 ck("safety-after-close",replay([{id:"c",kind:"close"},s]).stopped);
 ck("no-auto-resume",replay([s,q]).history[1]==="no-auto-resume");
 ck("resolution-not-restart",replay([a,s,v,q]).stopped&&!replay([a,s,v,q]).normalRestart);
 ck("late-report-audit",replay([s,a]).history[1]==="audit-only");
 ck("invalid-not-pending",replay([{...a,evidence:"invalid"}]).pending.length===0);
 return {checks};
}
console.log(JSON.stringify(compare(),null,2));
