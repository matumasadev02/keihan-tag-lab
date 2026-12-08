// Research-only synthetic comparison; no adopted parameters.
function clock(){
 // Seconds; illustrative schedule budgets only.
 const B=390*60,fixed=15*60,buffer=10*60,h0=10*60,W=30,V=15;
 const rows=[];for(const teams of [2,3])for(const T of [90,120,150].map(x=>x*60)){
  const slot=T+h0+W+V,need=teams*slot,R=B-fixed-buffer;
  rows.push({teams,T,slot,need,R,starts:R>=need,slack:R-need});
 }
 const checks=[];const ck=(n,v)=>{if(!v)throw Error(n);checks.push(n);};
 ck("two-120",rows.find(x=>x.teams===2&&x.T===7200).starts);ck("three-120",!rows.find(x=>x.teams===3&&x.T===7200).starts);ck("three-90",rows.find(x=>x.teams===3&&x.T===5400).starts);
 // Main mission issuance at fixed offsets, only full natural deadline fits within normal cap.
 function plan(T,first,period,duration){const out=[];for(let t=first;t<T;t+=period)if(t+duration<=T)out.push({start:t,deadline:t+duration});return out;}
 const plans=[];for(const T of [90,120,150])for(const first of [0,30])for(const duration of [20,30]){const v=plan(T,first,30,duration);ck(`plan-${T}-${first}-${duration}`,v.every((m,i)=>m.deadline<=T&&(i===0||v[i-1].deadline<=m.start)));plans.push({T,first,duration,missions:v});}
 ck("exact-cap",plan(90,0,30,30).at(-1).deadline===90);
 ck("cutoff",plan(100,0,30,20).at(-1).deadline===80);
 return {checks,rows,plans};
}
console.log(JSON.stringify(clock(),null,2));
