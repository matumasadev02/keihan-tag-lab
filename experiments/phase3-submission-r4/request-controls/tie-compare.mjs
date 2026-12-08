// Two abstract runner turns; comparison only; no adopted rules.
function solve(cfg,policy="optimal",tie="request"){
 const {H,p,low,limit,scope,anchor,exempt,wait}=cfg;
 if(!["request","wait"].includes(tie))throw Error("tie");
 if(!Number.isSafeInteger(H)||H<0||!Number.isSafeInteger(limit)||limit<0||!Number.isSafeInteger(wait)||wait<0||!["inning","match"].includes(scope)||!["offer","end"].includes(anchor)||typeof exempt!=="boolean"||![p,low].every(x=>Number.isFinite(x)&&x>=0&&x<=1)||!["all","select","optimal"].includes(policy))throw Error("config");
 const memo=new Map(),zero=()=>[0,0,0,0,0,0],add=(v,i,x=1)=>v.map((y,j)=>y+(j===i?x:0)),mix=(a,b,q)=>a.map((x,i)=>q*x+(1-q)*b[i]);
 // utility, success, offers (first inning), offers (second), rejects, abandoned
 function dp(i,t,b,c,phase,g=0,k=0){
  if(t===0)return i===1?zero():dp(1,H,scope==="inning"?limit:b,0,"idle");
  const key=[i,t,b,c,phase,g,k].join(",");if(memo.has(key))return memo.get(key);
  const tick=Math.max(0,c-1);
  const end=(success=false)=>dp(i,t-1,b,success&&exempt?0:anchor==="end"?wait:tick,"idle");
  let actions=[];
  if(phase==="idle"){
   if(t>=3&&b>0&&c===0){const cd=anchor==="offer"?wait:0;actions.push(["request",add(mix(dp(i,t-1,b-1,cd,"offer",1),dp(i,t-1,b-1,cd,"offer",0),p),2+i)]);}
   actions.push(["wait",dp(i,t-1,b,tick,"idle")]);
  }else if(phase==="offer"){
   actions.push(["accept",dp(i,t-1,b,tick,"active",g,2)],["reject",add(end(),4)]);
  }else{
   const good=add(add(end(true),0,g?2:1),1);
   const bad=k===1?end():dp(i,t-1,b,tick,"active",g,k-1);
   actions.push(["continue",mix(good,bad,g?.75:low)],["abandon",add(end(),5)]);
  }
  if(tie==="wait"&&policy==="optimal"&&phase==="idle")actions.reverse();
  let best=actions[0];if(policy==="select"&&phase==="offer"&&!g)best=actions[1];else if(policy==="optimal")for(const a of actions.slice(1))if(a[1][0]>best[1][0]+1e-12)best=a;
  memo.set(key,best[1]);return best[1];
 }
 const v=dp(0,H,limit,0,"idle");return {utility:v[0],success:v[1],first:v[2],second:v[3],offers:v[2]+v[3],reject:v[4],abandon:v[5]};
}

function compare(solve){const rows=[];for(const H of [6,10,14])for(const p of [.25,.75])for(const low of [.15,.45])for(const scope of ["inning","match"]){const cfg={H,p,low,limit:scope==="inning"?2:4,scope,anchor:"end",exempt:false,wait:0},a=solve(cfg,"optimal","request"),b=solve(cfg,"optimal","wait");if(Math.abs(a.utility-b.utility)>1e-9)throw Error("objective mismatch");rows.push({cfg,a,b});}return {rows,summary:["inning","match"].map(scope=>{const a=rows.filter(x=>x.cfg.scope===scope),avg=f=>a.reduce((s,x)=>s+f(x),0)/a.length;return {scope,n:a.length,firstRequest:avg(x=>x.a.first),secondRequest:avg(x=>x.a.second),firstWait:avg(x=>x.b.first),secondWait:avg(x=>x.b.second),utility:avg(x=>x.a.utility),different:a.filter(x=>Math.abs(x.a.first-x.b.first)>1e-9).length};})};}
console.log(JSON.stringify(compare(solve),null,2));
