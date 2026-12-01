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
 const rows={},coverage={},examples={};
 function stat(key){return rows[key]??={n:0,nowWinUtility:0,delayWinUtility:0,capWinUtility:0,positive:cfg.p.map(()=>0),negative:cfg.p.map(()=>0),equal:cfg.p.map(()=>0),runnerEarlyCertainPositive:0,stopAhead:0,stopBehind:0,stopTie:0,positiveByStop:[0,0,0]}}
 function visit(B,log){
  const inning=log.length+1,U=remaining(B,log);
  if(inning>cfg.maxDecisionInning||U<required)return;
  if(inning>=2)for(let t=1;t<T-1;t++){
   const R=U-h-t;
   if(![required-1,required,required+1].includes(R))continue;
   const offset=R-required,hunter=1-(log.length%2);
   const covKey=String(offset);
   const cov=coverage[covKey]??={n:0,byInning:{},byBudget:{},byHunter:{}};cov.n++;cov.byInning[inning]=(cov.byInning[inning]??0)+1;cov.byBudget[B]=(cov.byBudget[B]??0)+1;cov.byHunter[hunter]=(cov.byHunter[hunter]??0)+1;
   for(const m of models)for(const a of methods){
    const now=[...log,t],later=[...log,t+1],cap=[...log,T];
    const n=expected(B,now,m,a,hunter),l=expected(B,later,m,a,hunter),f=expected(B,cap,m,a,hunter),s=stat(`${m.id}/${a.id}/${offset}`);
    const stop=sign(margin(now,m,a)*(hunter===0?1:-1));
    s.n++;s.nowWinUtility+=n;s.delayWinUtility+=l;s.capWinUtility+=f;
    s[stop===1?"stopAhead":stop===-1?"stopBehind":"stopTie"]++;
    cfg.p.forEach((p,i)=>{const d=sign(p*l+(1-p)*f-n);s[d===1?"positive":d===-1?"negative":"equal"][i]++});
    if(l>n+epsilon){s.runnerEarlyCertainPositive++;s.positiveByStop[stop+1]++}
    if(offset===0&&l>n+epsilon&&!examples[`${m.id}/${a.id}`])examples[`${m.id}/${a.id}`]={B,log,t,hunter,now:n,delay:l,cap:f,stop};
   }
  }
  for(const L of cfg.future)visit(B,[...log,L]);
 }
 for(const B of cfg.budgets)visit(B,[]);
 // Previous PR25 example, rescaled by ten to the experiment's time units.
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
 return {cfg,models,methods,coverage,rows,examples};
}
console.log(JSON.stringify(runExperiment(), null, 2));
