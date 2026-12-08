// Finite synthetic single-team policy comparison; no adopted costs, score, or online lifecycle.
function solve(cfg, policy, memoize=true){
 const {H,p,qLow,resources,alt,mode}=cfg;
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
   const good=plus(plus(idle(),0,g?2:1),g?2:3);
   const bad=steps===1?idle():dp(t-1,b,m,0,"active",g,steps-1);
   actions.push(["continue",mix(good,bad,g?.75:qLow)],["abandon",plus(idle(),6)]);
  }
  let chosen=actions[0];
  if(policy==="optimal"){for(const a of actions.slice(1))if(objective(a[1])>objective(chosen[1])+1e-12)chosen=a;}
  else if(policy==="select"&&phase==="offer"&&!g)chosen=actions.find(a=>a[0]==="reject");
  if(memoize)memo.set(key,chosen[1]);return chosen[1];
 }
 const v=dp(H,quota,resources,0,"idle");
 return {utility:objective(v),mission:v[0],alternative:v[1],high:v[2],low:v[3],offers:v[4],rejects:v[5],abandons:v[6],expiries:v[7],offerCost:v[8],alternativeCost:v[9]};
}

function checks(){
 const base={H:8,p:.5,qLow:.15,resources:2,alt:.75,mode:"A0"};
 const names=[];const check=(n,f)=>{if(!f())throw Error(n);names.push(n);};
 const near=(a,b)=>Math.abs(a-b)<1e-9;
 check("zero-horizon",()=>solve({...base,H:0},"optimal").utility===0);
 check("no-offer-short",()=>solve({...base,H:2},"all").offers===0);
 check("one-high-attempt",()=>near(solve({...base,H:3,p:1,resources:0},"all").mission,1.5));
 check("two-high-attempt-steps",()=>near(solve({...base,H:4,p:1,resources:0},"all").mission,1.875));
 check("low-zero",()=>solve({...base,p:0,qLow:0,resources:0},"optimal").utility===0);
 check("resource-zero",()=>solve({...base,mode:"A4",resources:0},"optimal").offers===0);
 check("alternative-only",()=>near(solve({...base,H:2,resources:2},"optimal").utility,1.5));
 check("all-zero-offer-cost",()=>solve(base,"optimal").offerCost===0);
 for(const mode of ["A0","A1","A2","A3","A4"]){
  check("uncached-"+mode,()=>{const cfg={...base,H:6,mode};const a=solve(cfg,"optimal"),b=solve(cfg,"optimal",false);return Object.keys(a).every(k=>near(a[k],b[k]));});
  check("dominance-"+mode,()=>{const cfg={...base,mode};const a=solve(cfg,"optimal");return ["all","select"].every(p=>a.utility+1e-9>=solve(cfg,p).utility);});
 }
 check("quota",()=>solve({...base,H:14,mode:"A2"},"select").offers<=2+1e-9);
 check("resource-conservation",()=>{const a=solve({...base,mode:"A4"},"optimal");return a.offerCost+a.alternativeCost<=base.resources+1e-9;});
 return names;
}

function grid(){
 const rows=[];
 for(const H of [6,10,14])for(const p of [.25,.5,.75])for(const qLow of [.15,.45])for(const resources of [2,4])for(const alt of [0,.75])for(const mode of ["A0","A1","A2","A3","A4"]){
  const cfg={H,p,qLow,resources,alt,mode};
  const all=solve(cfg,"all"),select=solve(cfg,"select"),optimal=solve(cfg,"optimal");
  if(optimal.utility+1e-9<Math.max(all.utility,select.utility))throw Error("dominance");
  for(const v of [all,select,optimal]){
   if(v.offerCost+v.alternativeCost>resources+1e-9||v.high+v.low>v.offers+1e-9||v.mission<0||(["A2","A3"].includes(mode)&&v.offers>2+1e-9))throw Error("invariant");
  }
  rows.push({...cfg,all,select,optimal,gain:optimal.utility-all.utility});
 }
 return rows;
}

console.log(JSON.stringify({checks:checks(),grid:grid()},null,2));
