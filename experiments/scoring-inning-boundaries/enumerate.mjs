// Deterministic finite enumeration; no external dependencies or random seed.
function runExperiment(){
 const cfg={T:12,h:1,b:3,budgets:[29,34,39,42,55],future:[3,6,9,12],maxDecisionInning:6,epsilon:1e-9,p:[0,0.5,0.75,0.9,1]};
 const models=[{id:"S1_H2",q:0,beta:0,ks:100,kh:100},{id:"S1_H3",q:0,beta:.2,ks:100,kh:100},{id:"S4_H3",q:.2,beta:.2,ks:100,kh:100},{id:"S1_H3_KH50",q:0,beta:.2,ks:100,kh:50},{id:"S1_H3_KH150",q:0,beta:.2,ks:100,kh:150}];
 const methods=[{id:"sum"},{id:"role50",w:.5},{id:"role25",w:.25},{id:"role75",w:.75},{id:"extra0",lambda:0},{id:"extra25",lambda:.25},{id:"share"}];
 const {T,h,b,epsilon}=cfg, required=T+h;
 const remaining=(B,log)=>B-b-log.reduce((z,L)=>z+L+h,0);
 const score=(L,m)=>{const c=L<T?1:0,x=L/T;return [m.ks*((1-m.q)*x+m.q*(1-c)),c*m.kh*(m.beta+(1-m.beta)*(1-x))]};
 function margin(log,m,a){
  let total=0,rs=[0,0],hs=[0,0],rn=[0,0],hn=[0,0];
  log.forEach((L,i)=>{const [s,g]=score(L,m),r=i%2,j=1-r,sign=r===0?1:-1;rs[r]+=s;hs[j]+=g;rn[r]++;hn[j]++;
   if(a.id==="share"){if(s+g<=0)throw Error("undefined score share");total+=sign*(s-g)/(s+g)}
   else total+=sign*(s-g)*(a.lambda!==undefined&&i>=2?a.lambda:1);
  });
  if(a.w!==undefined){if(rn.some(n=>!n)||hn.some(n=>!n))throw Error("missing role");return a.w*(rs[0]/rn[0]-rs[1]/rn[1])/m.ks+(1-a.w)*(hs[0]/hn[0]-hs[1]/hn[1])/m.kh}
  return total;
 }
 const sign=x=>x>epsilon?1:x< -epsilon?-1:0;
 const util=(log,m,a,hunter)=>.5+.5*sign(margin(log,m,a)*(hunter===0?1:-1));
 function terminal(B,log){
  if(remaining(B,log)<required)return [{log,p:1}];
  return cfg.future.flatMap(L=>terminal(B,[...log,L]).map(o=>({...o,p:o.p/cfg.future.length})));
 }
 function expected(B,log,m,a,hunter){const all=terminal(B,log);if(Math.abs(all.reduce((v,x)=>v+x.p,0)-1)>epsilon)throw Error("probability mass");return all.reduce((v,x)=>v+x.p*util(x.log,m,a,hunter),0)}
 const rows={},coverage={},examples={},breakdown={},capExamples={},excludedLastCapture={},fixtures={};
 function stat(key){return rows[key]??={n:0,nowWinUtility:0,delayWinUtility:0,capWinUtility:0,positive:cfg.p.map(()=>0),negative:cfg.p.map(()=>0),equal:cfg.p.map(()=>0),runnerEarlyCertainPositive:0,stopAhead:0,stopBehind:0,stopTie:0,positiveByStop:[0,0,0]}}
 function countBin(group,key,outcomes){const bin=group[key]??={n:0,positive:cfg.p.map(()=>0),negative:cfg.p.map(()=>0),equal:cfg.p.map(()=>0)};bin.n++;outcomes.forEach((d,i)=>bin[d===1?"positive":d===-1?"negative":"equal"][i]++)}
 function visit(B,log){
  const inning=log.length+1,U=remaining(B,log);
  if(inning>cfg.maxDecisionInning||U<required)return;
  if(inning>=2){
   // t=T-1 is excluded: its one-unit-later outcome coincides with the cap.
   const lastOffset=U-h-(T-1)-required;
   if([-1,0,1].includes(lastOffset))excludedLastCapture[lastOffset]=(excludedLastCapture[lastOffset]??0)+1;
   for(let t=1;t<T-1;t++){
   const R=U-h-t;
   if(![required-1,required,required+1].includes(R))continue;
   const offset=R-required,hunter=1-(log.length%2);
   const covKey=String(offset);
   const cov=coverage[covKey]??={n:0,byInning:{},byBudget:{},byHunter:{}};cov.n++;cov.byInning[inning]=(cov.byInning[inning]??0)+1;cov.byBudget[B]=(cov.byBudget[B]??0)+1;cov.byHunter[hunter]=(cov.byHunter[hunter]??0)+1;
   for(const m of models)for(const a of methods){
    const now=[...log,t],later=[...log,t+1],cap=[...log,T];
    const key=`${m.id}/${a.id}/${offset}`;
    const n=expected(B,now,m,a,hunter),l=expected(B,later,m,a,hunter),f=expected(B,cap,m,a,hunter),s=stat(key);
    const stop=sign(margin(now,m,a)*(hunter===0?1:-1));
    s.n++;s.nowWinUtility+=n;s.delayWinUtility+=l;s.capWinUtility+=f;
    s[stop===1?"stopAhead":stop===-1?"stopBehind":"stopTie"]++;
    const outcomes=cfg.p.map(p=>sign(p*l+(1-p)*f-n));
    outcomes.forEach((d,i)=>s[d===1?"positive":d===-1?"negative":"equal"][i]++);
    if(l>n+epsilon){s.runnerEarlyCertainPositive++;s.positiveByStop[stop+1]++}
    if(offset===0&&l>n+epsilon&&!examples[`${m.id}/${a.id}`])examples[`${m.id}/${a.id}`]={B,log,t,hunter,now:n,delay:l,cap:f,stop};
    const b=breakdown[key]??={byParity:{},byInning:{},p90VsP100Positive:{both:0,only90:0,only100:0,neither:0}};
    countBin(b.byParity,inning%2?"odd":"even",outcomes);
    countBin(b.byInning,inning,outcomes);
    const [a90,a100]=[outcomes[3]===1,outcomes[4]===1];
    b.p90VsP100Positive[a90?(a100?"both":"only90"):(a100?"only100":"neither")]++;
    const detail={B,log,t,inning,hunter,R:{now:R,delay:R-1,cap:remaining(B,cap)},now:n,delay:l,cap:f,stop};
    if(f>n+epsilon&&!capExamples[key])capExamples[key]=detail;
    if(B===42&&log.join(",")==="3,9"&&t===10&&m.id==="S1_H3_KH150"&&a.id==="sum")fixtures.capAvoidsExtra=detail;
    if(B===29&&log.join(",")==="3,3"&&t===4&&m.id==="S1_H3"&&a.id==="role50")fixtures.weightedExampleRoleMean=detail;
    if(B===34&&log.join(",")==="3,6"&&t===6&&m.id==="S1_H3"&&a.id==="role50")fixtures.roleMeanBoundary=detail;
    if(B===55&&log.join(",")==="3,6,6,9"&&t===10&&m.id==="S1_H3"&&a.id==="role50")fixtures.capAtBoundary=detail;
   }
  }
  }
  for(const L of cfg.future)visit(B,[...log,L]);
 }
 for(const B of cfg.budgets)visit(B,[]);
 const m=models[1],a=methods[0];
 if(Math.abs(margin([9,6,1.2],m,a)+37)>epsilon)throw Error("PR25 immediate regression");
 if(Math.abs(margin([9,6.1],m,a)-(134.33333333333333-90.83333333333333))>epsilon)throw Error("PR25 delay regression");
 for(const model of models)for(const offset of [-1,0,1]){
  if(offset===0&&rows[`${model.id}/extra0/${offset}`].positive.at(-1)!==0)throw Error("zero extra boundary");
  if(offset!==0&&rows[`${model.id}/sum/${offset}`].positive.at(-1)!==0)throw Error("fixed inning count monotonicity");
  for(const method of methods){const s=rows[`${model.id}/${method.id}/${offset}`];if(s.positive.at(-1)!==s.runnerEarlyCertainPositive||s.positive.some((v,i)=>v+s.negative[i]+s.equal[i]!==s.n))throw Error("counts");}
 }
 for(const model of [models[0],models[2]])for(const offset of [-1,0,1])if(JSON.stringify(rows[`${model.id}/sum/${offset}`])!==JSON.stringify(rows[`${model.id}/share/${offset}`]))throw Error("constant sum equivalence");
 if(coverage[0].n!==493||coverage[-1].n!==627||coverage[1].n!==445)throw Error("coverage regression");
 for(const [key,s] of Object.entries(rows)){
  const b=breakdown[key],offset=key.split("/").at(-1);
  for(const bins of [Object.values(b.byParity),Object.values(b.byInning)]){
   if(bins.reduce((v,x)=>v+x.n,0)!==s.n)throw Error("breakdown n");
   for(const x of bins)if(x.positive.some((v,i)=>v+x.negative[i]+x.equal[i]!==x.n))throw Error("bin counts");
   for(const k of ["positive","negative","equal"])if(s[k].some((v,i)=>bins.reduce((z,x)=>z+x[k][i],0)!==v))throw Error("breakdown "+k);
  }
  const by=b.p90VsP100Positive;
  if(by.both+by.only90!==s.positive[3]||by.both+by.only100!==s.positive[4]||Object.values(by).reduce((v,x)=>v+x,0)!==s.n)throw Error("p comparison");
  if(b.byParity.even.n!==coverage[offset].byHunter[0]||b.byParity.odd.n!==coverage[offset].byHunter[1])throw Error("parity coverage");
 }
 for(const [key,even,odd] of [["S1_H3/sum/0",54,44],["S1_H3/role50/0",13,43],["S1_H2/role50/0",11,59]])if(breakdown[key].byParity.even.positive[4]!==even||breakdown[key].byParity.odd.positive[4]!==odd)throw Error("review parity regression");
 for(const [key,expectedValues] of Object.entries({capAvoidsExtra:[.75,.75,1],weightedExampleRoleMean:[.75,0,0],roleMeanBoundary:[.875,1,0],capAtBoundary:[.75,1,1]})){const x=fixtures[key];if(!x||[x.now,x.delay,x.cap].some((v,i)=>Math.abs(v-expectedValues[i])>epsilon))throw Error("review fixture "+key);}
 if(excludedLastCapture[0]!==17)throw Error("excluded t regression");
 return {cfg,models,methods,coverage,rows,examples,breakdown,capExamples,excludedLastCapture,fixtures};
}
console.log(JSON.stringify(runExperiment(), null, 2));
