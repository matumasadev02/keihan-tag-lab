// Standalone sensitivity variant of R3a (PR #222); research only.
function solve(cfg, policy, memoize=true){
 const {H,p,qLow,resources,alt,mode,F=0,B=0,censor='free'}=cfg;
 if(![0,1,2].includes(F)||![0,1,2].includes(B)||!['free','failure'].includes(censor))throw Error('penalty');
 if(!["A0","A1","A2","A3","A4"].includes(mode)||!["all","select","optimal"].includes(policy)||!Number.isSafeInteger(H)||H<0||!Number.isSafeInteger(resources)||resources<0||![p,qLow].every(x=>Number.isFinite(x)&&x>=0&&x<=1)||!Number.isFinite(alt)||alt<0)throw Error("config");
 const cd=mode==="A1"||mode==="A3"?2:0,quota=mode==="A2"||mode==="A3"?2:H,fee=mode==="A4"?1:0;
 const memo=new Map();
 // vector: mission utility, alternative utility, high success, low success, offers, reject, abandon, expiry, offer cost, alternative cost.
 const zero=()=>Array(12).fill(0);
 const plus=(v,k,n=1)=>v.map((x,i)=>x+(i===k?n:0));
 const mix=(a,b,w)=>a.map((x,i)=>w*x+(1-w)*b[i]);
 const objective=v=>v[0]+v[1];
 function dp(t,b,m,c,phase,g=0,steps=0){
  if(t===0)return phase==='active'&&censor==='failure'?plus(plus(zero(),0,-F),11):zero();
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
   const bad=steps===1?plus(plus(idle(),0,-F),10):dp(t-1,b,m,0,"active",g,steps-1);
   actions.push(["continue",mix(good,bad,g?.75:qLow)],["abandon",plus(plus(idle(),6),0,-B)]);
  }
  let chosen=actions[0];
  if(policy==="optimal"){for(const a of actions.slice(1))if(objective(a[1])>objective(chosen[1])+1e-12)chosen=a;}
  else if(policy==="select"&&phase==="offer"&&!g)chosen=actions.find(a=>a[0]==="reject");
  if(memoize)memo.set(key,chosen[1]);return chosen[1];
 }
 const v=dp(H,quota,resources,0,"idle");
 return {utility:objective(v),mission:v[0],alternative:v[1],high:v[2],low:v[3],offers:v[4],rejects:v[5],abandons:v[6],expiries:v[7],offerCost:v[8],alternativeCost:v[9],failures:v[10],terminalFailures:v[11]};
}


function checks(solve){const a={H:4,p:0,qLow:0,resources:0,alt:0,mode:"A0",F:1,B:0,censor:"free"};const out=[];const check=(n,v)=>{if(!v)throw Error(n);out.push(n);};check("failure-only-all",solve(a,"all").utility===-1&&solve(a,"all").failures===1);check("failure-only-optimal",solve(a,"optimal").utility===0);check("no-penalty",solve({...a,F:0},"all").utility===0);check("terminal-free",solve({...a,H:3},"all").utility===0);check("terminal-failure",solve({...a,H:3,censor:"failure"},"all").utility===-1);check("terminal-count",solve({...a,H:3,censor:"failure"},"all").terminalFailures===1);check("no-negative-optimum",solve({...a,B:2},"optimal").utility>=0);for(const mode of ["A0","A1","A2","A3"]){const cfg={...a,H:8,p:.5,qLow:.15,mode};check("dominance-"+mode,solve(cfg,"optimal").utility+1e-9>=Math.max(solve(cfg,"all").utility,solve(cfg,"select").utility));}return out;}

function grid(solve){const rows=[];for(const H of [3,4,8,14])for(const p of [.25,.75])for(const qLow of [.15,.45])for(const F of [0,1,2])for(const B of [0,1,2])for(const censor of ["free","failure"])for(const mode of ["A0","A1","A2","A3"]){const cfg={H,p,qLow,F,B,censor,mode,resources:0,alt:0};const all=solve(cfg,"all"),select=solve(cfg,"select"),optimal=solve(cfg,"optimal");if(optimal.utility+1e-9<Math.max(all.utility,select.utility)||optimal.utility< -1e-9)throw Error("dominance");for(const v of [all,select,optimal])if(Math.abs(v.mission-(2*v.high+v.low-F*(v.failures+v.terminalFailures)-B*v.abandons))>1e-8)throw Error("identity");rows.push({...cfg,all,select,optimal});}return rows;}

function summary(rows){return [[0,0],[1,0],[1,1],[2,0],[2,2]].flatMap(([F,B])=>["free","failure"].map(censor=>{const a=rows.filter(x=>x.F===F&&x.B===B&&x.censor===censor),avg=f=>a.reduce((s,x)=>s+f(x),0)/a.length;return {F,B,censor,n:a.length,utility:avg(x=>x.optimal.utility),offers:avg(x=>x.optimal.offers),abandons:avg(x=>x.optimal.abandons),success:avg(x=>x.optimal.high+x.optimal.low),reject:avg(x=>x.optimal.rejects),terminalFailures:avg(x=>x.optimal.terminalFailures)};}));}

const cases=checks(solve),rows=grid(solve); console.log(JSON.stringify({cases,summary:summary(rows),rows},null,2));
