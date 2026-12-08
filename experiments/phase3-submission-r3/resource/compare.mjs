// Standalone sensitivity variant of R3a (PR #222); research only.
function solve(cfg, policy, memoize=true){
 const {H,p,qLow,resources,alt,mode,period=0,cap=resources}=cfg;
 if(![0,2,4].includes(period)||!Number.isSafeInteger(cap)||cap<resources)throw Error("refill");
 if(!["A0","A1","A2","A3","A4","A4C"].includes(mode)||!["all","select","optimal"].includes(policy)||!Number.isSafeInteger(H)||H<0||!Number.isSafeInteger(resources)||resources<0||![p,qLow].every(x=>Number.isFinite(x)&&x>=0&&x<=1)||!Number.isFinite(alt)||alt<0)throw Error("config");
 const cd=mode==="A1"||mode==="A3"||mode==="A4C"?2:0,quota=mode==="A2"||mode==="A3"?2:H,fee=mode==="A4"||mode==="A4C"?1:0;
 const memo=new Map();
 // vector: mission utility, alternative utility, high success, low success, offers, reject, abandon, expiry, offer cost, alternative cost.
 const zero=()=>Array(11).fill(0);
 const plus=(v,k,n=1)=>v.map((x,i)=>x+(i===k?n:0));
 const mix=(a,b,w)=>a.map((x,i)=>w*x+(1-w)*b[i]);
 const objective=v=>v[0]+v[1];
 function dp(t,b,m,c,phase,g=0,steps=0){
  if(t===0)return zero();
  const key=[t,b,m,c,phase,g,steps].join(",");
  if(memoize&&memo.has(key))return memo.get(key);
  function advance(b1,m1,c1,phase1,g1=0,steps1=0){
   const credit=Number(period>0&&(H-t+1)%period===0&&m1<cap);
   return plus(dp(t-1,b1,m1+credit,c1,phase1,g1,steps1),10,credit);
  }
  const idle=(cool=cd)=>advance(b,m,cool,"idle");
  let actions=[];
  if(phase==="idle"){
   if(t>=3&&c===0&&b>0&&m>=fee){
    const a=advance(b-1,m-fee,0,"offer",1),z=advance(b-1,m-fee,0,"offer",0);
    actions.push(["request",plus(plus(mix(a,z,p),4),8,fee)]);
   }
   if(m>0&&alt>0)actions.push(["alternative",plus(plus(advance(b,m-1,Math.max(0,c-1),"idle"),1,alt),9)]);
   actions.push(["wait",advance(b,m,Math.max(0,c-1),"idle")]);
  }else if(phase==="offer"){
   actions.push(["accept",advance(b,m,0,"active",g,2)],["reject",plus(idle(),5)],["expire",plus(idle(),7)]);
  }else{
   const good=plus(plus(idle(),0,g?2:1),g?2:3);
   const bad=steps===1?idle():advance(b,m,0,"active",g,steps-1);
   actions.push(["continue",mix(good,bad,g?.75:qLow)],["abandon",plus(idle(),6)]);
  }
  let chosen=actions[0];
  if(policy==="optimal"){for(const a of actions.slice(1))if(objective(a[1])>objective(chosen[1])+1e-12)chosen=a;}
  else if(policy==="select"&&phase==="offer"&&!g)chosen=actions.find(a=>a[0]==="reject");
  if(memoize)memo.set(key,chosen[1]);return chosen[1];
 }
 const v=dp(H,quota,resources,0,"idle");
 return {utility:objective(v),mission:v[0],alternative:v[1],high:v[2],low:v[3],offers:v[4],rejects:v[5],abandons:v[6],expiries:v[7],offerCost:v[8],alternativeCost:v[9],credited:v[10]};
}


function checks(solve){const a={H:8,p:.5,qLow:.15,resources:2,alt:0,mode:"A4C",period:0,cap:4};const names=[];const check=(n,v)=>{if(!v)throw Error(n);names.push(n);};for(const pol of ["all","select","optimal"]){const v=solve(a,pol);check("zero-alt-"+pol,v.alternativeCost===0&&v.offerCost<=2+1e-9);check("refill-conservation-"+pol,(()=>{const x=solve({...a,period:2,alt:.75},pol);return x.offerCost+x.alternativeCost<=a.resources+x.credited+1e-9&&x.credited<=4+1e-9;})());}check("no-resource-no-refill",solve({...a,resources:0,cap:0},"optimal").offers===0);check("refill-enables-request",solve({...a,resources:0,cap:1,period:2,p:1},"optimal").offers>0);check("zero-capacity",solve({...a,resources:0,cap:0,period:2},"optimal").credited===0);check("full-capacity",solve({...a,H:2,period:2,cap:2,mode:"A4"},"all").credited===0);check("terminal-credit",solve({...a,H:2,period:2,resources:0,cap:1},"all").credited===1);check("dominance",solve({...a,period:2,alt:.75},"optimal").utility+1e-9>=solve({...a,period:2,alt:.75},"all").utility);return names;}

function grid(solve){const rows=[];for(const H of [6,10,14])for(const p of [.25,.75])for(const resources of [0,2,4])for(const alt of [0,.75,1.5])for(const period of [0,2,4])for(const mode of ["A4","A4C"]){const cfg={H,p,qLow:.15,resources,alt,period,cap:4,mode};const all=solve(cfg,"all"),select=solve(cfg,"select"),optimal=solve(cfg,"optimal");for(const v of [all,select,optimal])if(v.offerCost+v.alternativeCost>resources+v.credited+1e-9||v.credited>(period?Math.floor(H/period):0)+1e-9)throw Error("conservation");if(optimal.utility+1e-9<Math.max(all.utility,select.utility))throw Error("dominance");rows.push({...cfg,all,select,optimal});}return rows;}

function summary(rows){return ["A4","A4C"].flatMap(mode=>[0,2,4].map(period=>{const a=rows.filter(x=>x.mode===mode&&x.period===period),avg=f=>a.reduce((s,x)=>s+f(x),0)/a.length;return {mode,period,n:a.length,mission:avg(x=>x.optimal.mission),offers:avg(x=>x.optimal.offers),noRequest:a.filter(x=>x.optimal.offers<1e-9).length,altCost:avg(x=>x.optimal.alternativeCost),credited:avg(x=>x.optimal.credited)};}));}

const cases=checks(solve),rows=grid(solve); console.log(JSON.stringify({cases,summary:summary(rows),rows},null,2));
