// Standalone sensitivity variant of R3a (PR #222); research only.
function solve(cfg, policy, memoize=true){
 const {H,p,qLow,resources,alt,mode,dHigh=1,dLow=1}=cfg;
 if(![1,2,3].includes(dHigh)||![1,2,3].includes(dLow))throw Error('duration');
 if(!["A0","A1","A2","A3","A4"].includes(mode)||!["all","select","optimal"].includes(policy)||!Number.isSafeInteger(H)||H<0||!Number.isSafeInteger(resources)||resources<0||![p,qLow].every(x=>Number.isFinite(x)&&x>=0&&x<=1)||!Number.isFinite(alt)||alt<0)throw Error("config");
 const cd=mode==="A1"||mode==="A3"?2:0,quota=mode==="A2"||mode==="A3"?2:H,fee=mode==="A4"?1:0;
 const memo=new Map();
 // vector: mission utility, alternative utility, high success, low success, offers, reject, abandon, expiry, offer cost, alternative cost.
 const zero=()=>Array(10).fill(0);
 const plus=(v,k,n=1)=>v.map((x,i)=>x+(i===k?n:0));
 const mix=(a,b,w)=>a.map((x,i)=>w*x+(1-w)*b[i]);
 const objective=v=>v[0]+v[1];
 function dp(t,b,m,c,phase,g=0,steps=0){
  if(t===0)return zero();
  const key=[t,b,m,c,phase,g,steps].join(",");
  if(memoize&&memo.has(key))return memo.get(key);
  const idle=(cool=cd)=>dp(t-1,b,m,cool,"idle");
  let actions=[];
  if(phase==="idle"){
   if(t>=3&&c===0&&b>0&&m>=fee){
    const a=dp(t-1,b-1,m-fee,0,"offer",1),z=dp(t-1,b-1,m-fee,0,"offer",0);
    actions.push(["request",plus(plus(mix(a,z,p),4),8,fee)]);
   }
   if(m>0)actions.push(["alternative",plus(plus(dp(t-1,b,m-1,Math.max(0,c-1),"idle"),1,alt),9)]);
   actions.push(["wait",dp(t-1,b,m,Math.max(0,c-1),"idle")]);
  }else if(phase==="offer"){
   actions.push(["accept",dp(t-1,b,m,0,"active",g,2)],["reject",plus(idle(),5)],["expire",plus(idle(),7)]);
  }else{
   const duration=g?dHigh:dLow;
   if(t>=duration){
    const next=dp(t-duration,b,m,cd,"idle");
    const good=plus(plus(next,0,g?2:1),g?2:3);
    const bad=steps===1?next:dp(t-duration,b,m,0,"active",g,steps-1);
    actions.push(["continue",mix(good,bad,g?.75:qLow)]);
   }
   actions.push(["abandon",plus(idle(),6)]);
  }
  let chosen=actions[0];
  if(policy==="optimal"){for(const a of actions.slice(1))if(objective(a[1])>objective(chosen[1])+1e-12)chosen=a;}
  else if(policy==="select"&&phase==="offer"&&!g)chosen=actions.find(a=>a[0]==="reject");
  if(memoize)memo.set(key,chosen[1]);return chosen[1];
 }
 const v=dp(H,quota,resources,0,"idle");
 return {utility:objective(v),mission:v[0],alternative:v[1],high:v[2],low:v[3],offers:v[4],rejects:v[5],abandons:v[6],expiries:v[7],offerCost:v[8],alternativeCost:v[9]};
}


function checks(solve){const a={H:4,p:1,qLow:.15,resources:0,alt:0,mode:"A0",dHigh:1,dLow:1};const out=[];const check=(n,v)=>{if(!v)throw Error(n);out.push(n);};check("two-attempt-baseline",Math.abs(solve(a,"all").utility-1.875)<1e-9);check("duration-two-one-attempt",Math.abs(solve({...a,dHigh:2},"all").utility-1.5)<1e-9);check("duration-three-no-attempt",solve({...a,dHigh:3},"all").mission===0);check("duration-three-fits",Math.abs(solve({...a,H:5,dHigh:3},"all").utility-1.5)<1e-9);check("short-horizon",solve({...a,H:2},"optimal").offers===0);check("zero-horizon",solve({...a,H:0},"optimal").utility===0);for(const mode of ["A0","A1","A2","A3"]){const cfg={...a,mode,H:8,p:.5,dHigh:2,dLow:1};const x=solve(cfg,"optimal");check("dominance-"+mode,x.utility+1e-9>=Math.max(solve(cfg,"all").utility,solve(cfg,"select").utility));check("uncached-"+mode,Math.abs(solve({...cfg,H:6},"optimal",false).utility-solve({...cfg,H:6},"optimal").utility)<1e-9);}return out;}

function grid(solve){const rows=[];for(const H of [3,5,8,14])for(const p of [.25,.75])for(const qLow of [.15,.45])for(const dHigh of [1,2,3])for(const dLow of [1,2,3])for(const mode of ["A0","A1","A2","A3"]){const cfg={H,p,qLow,dHigh,dLow,mode,resources:0,alt:0};const all=solve(cfg,"all"),select=solve(cfg,"select"),optimal=solve(cfg,"optimal");if(optimal.utility+1e-9<Math.max(all.utility,select.utility)||optimal.high+optimal.low>optimal.offers+1e-9)throw Error("invariant");rows.push({...cfg,all,select,optimal});}return rows;}

function summary(rows){return ["A0","A1","A2","A3"].flatMap(mode=>["equal","high-long","low-long"].map(shape=>{const a=rows.filter(x=>x.mode===mode&&(shape==="equal"?x.dHigh===x.dLow:shape==="high-long"?x.dHigh>x.dLow:x.dHigh<x.dLow));const avg=f=>a.reduce((s,x)=>s+f(x),0)/a.length;return {mode,shape,n:a.length,mission:avg(x=>x.optimal.mission),gain:avg(x=>x.optimal.utility-x.all.utility),reject:avg(x=>x.optimal.rejects),abandon:avg(x=>x.optimal.abandons)};}));}

const cases=checks(solve),rows=grid(solve); console.log(JSON.stringify({cases,summary:summary(rows),rows},null,2));
