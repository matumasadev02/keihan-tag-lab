// Forward probability flow over the finite game from PR #44; research only.
// Solver changes: secondary hunter tie preference and collection of local policies.
export function runParameterSensitivity(reference,axis,tie='wait'){
 const initialNear=.5;
 if(!['baseline','weights','scores','time'].includes(axis))throw Error('unknown axis');
 const budgets=axis==='time'?[15,16,17,19,20,21]:[14,18,22];

 if(!['wait','withdraw'].includes(tie))throw Error('unknown tie')
 const cfg={T:5,h:1,b:2,budgets:[...budgets],eps:1e-9,initialNear};
 const models=[{id:"S1_H2",q:0,beta:0},{id:"S1_H3",q:0,beta:.2},{id:"S4_H3",q:.2,beta:.2}];
 const methods=[{id:"sum"},{id:"role50",w:.5},{id:"extra25",lambda:.25},{id:"extra0",lambda:0}];
 if(axis==='weights')methods.push({id:'role25',w:.25},{id:'role75',w:.75},{id:'extra10',lambda:.1},{id:'extra50',lambda:.5},{id:'extra75',lambda:.75},{id:'extra100',lambda:1});
 if(axis==='scores')models.push({id:'q40_b20',q:.4,beta:.2},{id:'q20_b00',q:.2,beta:0},{id:'q20_b40',q:.2,beta:.4},{id:'q00_b40',q:0,beta:.4});
 const kernels=[{id:"lossy",capture:[[.25,.75],[.75,1]],nearAfterMiss:[[.15,.4],[.3,.6]],nearAfterWait:[[.1,.5],[.25,.75]]},{id:"sticky",capture:[[.25,.75],[.75,1]],nearAfterMiss:[[.3,.65],[.7,.9]],nearAfterWait:[[.3,.65],[.8,.95]]}];
 const modes=["fixed","A_opt","B_opt","equilibrium"];
 const names=["innings","captures","multiExtra","unusedTime","decisions","wait","withdraw","yield","strictWait","strictWithdraw","strictYield","mixedYieldRequired","pureEvadeGapSum"];
 const {T,h,b,eps}=cfg;
 const unit=(n,i)=>Array.from({length:n},(_,j)=>i===j?1:0);
 const zero=()=>Array(names.length).fill(0);
 function matrixGame(M,optH,optR){
  let row=unit(3,0),col=unit(2,0);
  if(optH&&!optR){let best=M[0][0];for(let i=1;i<3;i++)if(M[i][0]>best+eps){row=unit(3,i);best=M[i][0];}}
  if(!optH&&optR&&M[0][1]<M[0][0]-eps)col=unit(2,1);
  if(optH&&optR){
   // The runner minimizes the upper envelope of affine hunter payoffs.
   const qs=[0,1];
   for(let i=0;i<3;i++)for(let j=i+1;j<3;j++){const den=(M[i][1]-M[i][0])-(M[j][1]-M[j][0]);if(Math.abs(den)>eps){const q=(M[j][0]-M[i][0])/den;if(q>0&&q<1)qs.push(q)}}
   let upper=Infinity,bq=0;
   for(const q of qs){const v=Math.max(...M.map(r=>q*r[1]+(1-q)*r[0]));if(v<upper-eps||(Math.abs(v-upper)<=eps&&q<bq)){upper=v;bq=q}}
   col=[1-bq,bq];
   // The hunter maximizes the lower envelope of two column payoffs.
   const rs=[unit(3,0),unit(3,1),unit(3,2)];
   for(let i=0;i<3;i++)for(let j=i+1;j<3;j++){const di=M[i][0]-M[i][1],dj=M[j][0]-M[j][1],den=di-dj;if(Math.abs(den)>eps){const w=-dj/den;if(w>0&&w<1){const r=unit(3,-1);r[i]=w;r[j]=1-w;rs.push(r)}}}
   let lower=-Infinity;
   for(const r of rs){const v=Math.min(...[0,1].map(j=>r.reduce((s,w,i)=>s+w*M[i][j],0)));if(v>lower+eps||(Math.abs(v-lower)<=eps&&(r[0]>row[0]+eps||(Math.abs(r[0]-row[0])<=eps&&r[tie==='wait'?1:2]>row[tie==='wait'?1:2]+eps)))){lower=v;row=r}}
   if(Math.abs(upper-lower)>1e-7)throw Error("minimax duality");
  }
  const v=row.reduce((s,w,i)=>s+w*(col[0]*M[i][0]+col[1]*M[i][1]),0);
  if(optH&&Math.max(...M.map(r=>r[0]*col[0]+r[1]*col[1]))>v+1e-7)throw Error("hunter deviation");
  if(optR&&Math.min(...[0,1].map(j=>row.reduce((s,w,i)=>s+w*M[i][j],0)))<v-1e-7)throw Error("runner deviation");
  return {row,col,v};
 }
 const test=matrixGame([[1,0],[0,1],[.4,.4]],true,true);if(Math.abs(test.v-.5)>eps||Math.abs(test.row[0]-.5)>eps||Math.abs(test.col[0]-.5)>eps)throw Error("mixed fixture");
 const pure=matrixGame([[.7,.7],[.5,.6],[.2,.3]],true,true);if(Math.abs(pure.v-.7)>eps||pure.row[0]!==1||pure.col[0]!==1)throw Error("pure fixture");
 function solve(B,model,method,kernel,mode,first=0,stop="D016"){
  const memo=new Map(),startMemo=new Map(),finishMemo=new Map(),examples={},mixedYieldNodes=[],policy=new Map();
  const R=log=>B-b-log.reduce((s,L)=>s+L+h,0);
  const score=L=>{const c=L<T?1:0,x=L/T;return [100*((1-model.q)*x+model.q*(1-c)),100*c*(model.beta+(1-model.beta)*(1-x))]};
  function terminal(log){
   if(log.length<2||R(log)<0)throw Error("reservation");
   const rs=[0,0],hs=[0,0],rn=[0,0],hn=[0,0];let d=0;
   log.forEach((L,i)=>{const r=(first+i)%2,g=1-r,[s,k]=score(L);rs[r]+=s;hs[g]+=k;rn[r]++;hn[g]++;d+=(r===0?1:-1)*(s-k)*(i>=2&&method.lambda!==undefined?method.lambda:1)});
   if(method.w!==undefined){if(rn.some(x=>!x)||hn.some(x=>!x))throw Error("missing role");d=method.w*(rs[0]/rn[0]-rs[1]/rn[1])/100+(1-method.w)*(hs[0]/hn[0]-hs[1]/hn[1])/100}
   const stats=zero();stats[2]=log.length>=4?1:0;stats[3]=R(log);return {v:d>eps?1:d< -eps?0:.5,s:stats};
  }
  function combine(terms){let v=0;const s=zero();let total=0;for(const [w,a] of terms){total+=w;v+=w*a.v;for(let i=0;i<s.length;i++)s[i]+=w*a.s[i]}if(Math.abs(total-1)>eps||v< -eps||v>1+eps)throw Error("probability");return {v,s}}
  const opt=team=>mode==="equilibrium"||mode===(team===0?"A_opt":"B_opt");
  function start(log){
   const key=log.join(",");if(startMemo.has(key))return startMemo.get(key);let out;
   if(R(log)<T+h||(stop==="fixed2"&&log.length===2))out=terminal(log);
   else out=combine([[cfg.initialNear,node(log,1,1)],[1-cfg.initialNear,node(log,1,0)]]);
   startMemo.set(key,out);return out;
  }
  function finish(log,L){
   const key=log.concat(L).join(",");if(finishMemo.has(key))return finishMemo.get(key);
   const next=start([...log,L]),s=[...next.s];s[0]++;s[1]+=L<T?1:0;const out={v:next.v,s};finishMemo.set(key,out);return out;
  }
  function node(log,t,z){
   const key=`${log.join(",")}|${t}|${z}`;if(memo.has(key))return memo.get(key);
   const runner=(first+log.length)%2,hunter=1-runner;
   const cells=Array.from({length:3},(_,i)=>Array.from({length:2},(_,j)=>{
    if(i===2)return finish(log,T);
    const p=i===0?kernel.capture[z][j]:0,near=i===0?kernel.nearAfterMiss[z][j]:kernel.nearAfterWait[z][j];
    const after=t===T-1?finish(log,T):combine([[near,node(log,t+1,1)],[1-near,node(log,t+1,0)]]);
    return combine([[p,finish(log,t)],[1-p,after]]);
   }));
   const M=cells.map(r=>r.map(x=>hunter===0?x.v:1-x.v));
   const {row,col,v}=matrixGame(M,opt(hunter),opt(runner));
   const out=combine(cells.flatMap((r,i)=>r.map((x,j)=>[row[i]*col[j],x])));
   if(Math.abs(out.v-(hunter===0?v:1-v))>1e-7)throw Error("orientation");
   out.s[4]++;out.s[5]+=row[1];out.s[6]+=row[2];out.s[7]+=col[1];
   const qH=M.map(r=>r[0]*col[0]+r[1]*col[1]),qR=[0,1].map(j=>row.reduce((s,w,i)=>s+w*M[i][j],0));
   const flags=[qH[1]>qH[0]+eps,qH[2]>qH[0]+eps,qR[1]<qR[0]-eps];
   const detail={log,t,z,hunter,Rnow:R([...log,t]),Rcap:R([...log,T]),M,row,col,qH,qR};
   flags.forEach((f,i)=>{if(f){out.s[8+i]++;const name=names[8+i];if(!examples[name])examples[name]=detail}});
   // Diagnose the local restriction to pure evade, allowing the hunter to best respond.
   // This holds continuation values fixed; it is not the loss from a global policy restriction.
   if(mode==="equilibrium"&&col[1]>eps){
    const pureEvadeValue=Math.max(...M.map(r=>r[0])),pureYieldValue=Math.max(...M.map(r=>r[1]));
    const pureEvadeGap=pureEvadeValue-v,pureYieldGap=pureYieldValue-v;
    const interior=col[0]>eps,requiredMixed=interior&&pureEvadeGap>1e-7&&pureYieldGap>1e-7;
    if(interior&&Math.abs(qR[0]-qR[1])>1e-7)throw Error("mixed indifference");
    mixedYieldNodes.push({...detail,v,pureEvadeValue,pureYieldValue,pureEvadeGap,pureYieldGap,interior,requiredMixed});
    if(requiredMixed){out.s[11]++;out.s[12]+=pureEvadeGap;}
   }
   policy.set(key,detail);
   memo.set(key,out);return out;
  }
  const out=start([]);if(out.s[0]<2-eps||out.s[1]>out.s[0]+eps||out.s[3]<-eps||out.s[2]<-eps||out.s[2]>1+eps)throw Error("root invariants");
  if(stop==="D016"&&out.s[3]>=T+h+eps)throw Error("extra required");
  if(stop==="fixed2"&&(Math.abs(out.s[0]-2)>eps||out.s[2]!==0))throw Error("fixed horizon");
  const stats=Object.fromEntries(names.map((k,i)=>[k,out.s[i]]));
  const metrics=forward(policy,log=>terminal(log).v,R,B,kernel,stop,stats,out.v);
  return {utilityA:out.v,stats,metrics};
 }


 // Each event has its own marginal no-event mass; no independence assumption.
 const eventNames=["strictWait","strictWithdraw","strictYield","anyStrict","requiredMixed"];
 const gapNames=eventNames.slice(0,3),tol=1e-7;
 const zeros=()=>eventNames.map(()=>0);
 const close=(a,b,label)=>{if(!Number.isFinite(a)||!Number.isFinite(b)||Math.abs(a-b)>tol)throw Error(label+": "+a+" vs "+b)};
 const check=(p,label)=>{if(!Number.isFinite(p)||p< -tol||p>1+tol)throw Error(label+": "+p)};
 function forward(policy,terminalValue,R,B,kernel,stop,stats,utility){
  const flows=new Map(),rounds=[],counts=zeros(),match=zeros(),gapSums=[0,0,0],maxGap=[0,0,0],selected=[0,0,0];
  let terminalMass=0,terminalUtility=0,decisions=0,captures=0,unused=0;
  const key=(log,t,z)=>log.join(",")+"|"+t+"|"+z;
  const round=i=>rounds[i]??(rounds[i]={reach:0,hit:zeros()});
  function add(log,t,z,m,u,v){
   if(m===0)return;
   const k=key(log,t,z);if(!policy.has(k))throw Error("missing policy");
   const f=flows.get(k)??{m:0,u:zeros(),v:zeros()};f.m+=m;
   for(let i=0;i<eventNames.length;i++){f.u[i]+=u[i];f.v[i]+=v[i]}
   flows.set(k,f);
  }
  function start(log,m,u){
   if(m===0)return;
   if(R(log)<T+h||(stop==="fixed2"&&log.length===2)){
    terminalMass+=m;terminalUtility+=m*terminalValue(log);unused+=m*R(log);return;
   }
   round(log.length).reach+=m;
   for(const [z,p] of [[1,cfg.initialNear],[0,1-cfg.initialNear]])add(log,1,z,p*m,u.map(x=>p*x),zeros().map(()=>p*m));
  }
  start([],1,zeros().map(()=>1));
  // The DAG order is completed inning count, then current time; z has no same-time edges.
  const ordered=[...policy.values()].sort((a,b)=>a.log.length-b.log.length||a.t-b.t);
  for(const d of ordered){
   const f=flows.get(key(d.log,d.t,d.z));if(!f||f.m===0)continue;
   const {m,u,v}=f,{log,t,z,row,col,M,qH,qR}=d,rd=round(log.length);
   check(m,"state mass");decisions+=m;selected[0]+=m*row[1];selected[1]+=m*row[2];selected[2]+=m*col[1];
   const gaps=[qH[1]-qH[0],qH[2]-qH[0],qR[0]-qR[1]];
   const flags=gaps.map(g=>g>eps);
   const vv=row.reduce((s,w,i)=>s+w*(col[0]*M[i][0]+col[1]*M[i][1]),0);
   const required=col[0]>eps&&col[1]>eps&&[0,1].every(j=>Math.max(...M.map(a=>a[j]))-vv>1e-7);
   flags.push(flags.some(Boolean),required);
   for(let i=0;i<eventNames.length;i++){
    if(u[i]< -tol||v[i]< -tol||u[i]>m+tol||v[i]>m+tol)throw Error("survival mass");
    if(flags[i]){counts[i]+=m;match[i]+=u[i];rd.hit[i]+=v[i];u[i]=0;v[i]=0;if(i<3){gapSums[i]+=m*gaps[i];maxGap[i]=Math.max(maxGap[i],gaps[i])}}
   }
   function advance(p,L,nextZ){
    if(p===0)return;
    const mm=p*m,uu=u.map(x=>p*x);
    if(L!==null){if(L<T)captures+=mm;start([...log,L],mm,uu)}
    else add(log,t+1,nextZ,mm,uu,v.map(x=>p*x));
   }
   for(let i=0;i<3;i++)for(let j=0;j<2;j++){
    const p=row[i]*col[j];if(i===2){advance(p,T);continue}
    const cap=i===0?kernel.capture[z][j]:0,near=i===0?kernel.nearAfterMiss[z][j]:kernel.nearAfterWait[z][j];
    advance(p*cap,t);
    if(t===T-1)advance(p*(1-cap),T);
    else {advance(p*(1-cap)*near,null,1);advance(p*(1-cap)*(1-near),null,0)}
   }
  }
  close(terminalMass,1,"terminal mass");close(terminalUtility,utility,"forward utility");
  close(decisions,stats.decisions,"decision count");close(captures,stats.captures,"captures");close(unused,stats.unusedTime,"unused");
  ["wait","withdraw","yield"].forEach((k,i)=>close(selected[i],stats[k],"selected "+k));
  ["strictWait","strictWithdraw","strictYield","mixedYieldRequired"].forEach((k,i)=>close(counts[i===3?4:i],stats[k],"event count "+k));
  close(rounds.reduce((s,x)=>s+x.reach,0),stats.innings,"round reach");
  const affected=zeros();
  const byRound=rounds.map((x,i)=>{
   check(x.reach,"round reach");if(i>0&&x.reach>rounds[i-1].reach+tol)throw Error("round reach order");
   const conditional=x.hit.map((v,j)=>{if(v>x.reach+tol)throw Error("round hit");affected[j]+=v;const p=v/x.reach;check(p,"conditional hit");return p});
   return {reach:x.reach,hit:x.hit,conditional};
  });
  for(let i=0;i<eventNames.length;i++){check(match[i],"match hit");if(match[i]>affected[i]+tol||affected[i]>counts[i]+tol||counts[i]>decisions+tol)throw Error("hit/count order")}
  for(let i=0;i<3;i++){if(gapSums[i]<0||gapSums[i]>counts[i]+tol||maxGap[i]>1+tol)throw Error("gap bounds")}
  for(let i=0;i<3;i++)if(match[3]+tol<match[i]||counts[3]+tol<counts[i])throw Error("union lower bound");
  if(match[3]>match.slice(0,3).reduce((a,b)=>a+b,0)+tol||counts[3]>counts.slice(0,3).reduce((a,b)=>a+b,0)+tol)throw Error("union upper bound");
  return {count:counts,matchProbability:match,affectedInnings:affected,gapSum:gapSums,conditionalMeanGap:gapSums.map((g,i)=>counts[i]>0?g/counts[i]:null),maxReachedGap:maxGap,byRound};
 }
 let referenceChecks=0,referenceStatisticsChecks=0;
 const refKeys=["strictWait","strictWithdraw","strictYield","wait","withdraw","yield","innings","multiExtra","unusedTime","mixedYieldRequired","pureEvadeGapSum"];
 const nearModes=["original"],stops=["D016","fixed2"],rows=[];
 const rowKey=x=>[x.B,x.kernel,x.model,x.method,x.nearMode,x.stop].join("|");
 const refs=new Map(reference.rows.map(x=>[rowKey(x),x]));
 if(refs.size!==432)throw Error("reference size");
 for(const B of cfg.budgets)for(const k of kernels)for(const m of models)for(const a of methods)for(const nearMode of nearModes)for(const stop of stops){
  const kernel={...k,nearAfterMiss:nearMode==="commonWait"?k.nearAfterWait:k.nearAfterMiss,nearAfterWait:nearMode==="commonMiss"?k.nearAfterMiss:k.nearAfterWait};
  const eq=solve(B,m,a,kernel,"equilibrium",0,stop),swap=solve(B,m,a,kernel,"equilibrium",1,stop);
  const id={B,kernel:k.id,model:m.id,method:a.id,nearMode,stop},ref=refs.get(rowKey(id));
  if(ref){close(eq.utilityA,ref.utilityA,'reference utility');referenceChecks++;if(tie==='wait'){for(const key of refKeys)close(eq.stats[key],ref[key],'reference '+key);referenceStatisticsChecks++;}}
  close(eq.utilityA+swap.utilityA,1,'swap utility');
  for(const key of ["count","matchProbability","affectedInnings","gapSum","maxReachedGap"]){
   eq.metrics[key].forEach((v,i)=>close(v,swap.metrics[key][i],"swap "+key));
  }
  eq.metrics.byRound.forEach((x,i)=>{const y=swap.metrics.byRound[i];if(!y)throw Error("swap round");close(x.reach,y.reach,"swap reach");x.hit.forEach((v,j)=>close(v,y.hit[j],"swap hit"))});
  rows.push({...id,utilityA:eq.utilityA,swappedUtilityA:swap.utilityA,selected:[eq.stats.wait,eq.stats.withdraw,eq.stats.yield],...eq.metrics});
 }
 return {axis,initialNear,budgets:cfg.budgets,models,methods,tie,eventNames,gapNames,validation:{conditions:rows.length,forwardChecks:rows.length*2,swapChecks:rows.length,referenceUtilityChecks:referenceChecks,referenceStatisticsChecks,tolerance:tol},rows};
}
