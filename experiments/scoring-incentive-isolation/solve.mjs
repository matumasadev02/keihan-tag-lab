// Factorial isolation of strategic scoring incentives. Unadopted research.
// Solver core copied without changes from PR #32 (blob 49e7d684adef059de34fc080e00747adf7ff465f).
// Only the experiment driver below differs; keep the baseline regression checks.
function runIsolation(reference){
 const cfg={T:5,h:1,b:2,budgets:[14,18,22],eps:1e-9,initialNear:.5};
 const models=[{id:"S1_H2",q:0,beta:0},{id:"S1_H3",q:0,beta:.2},{id:"S4_H3",q:.2,beta:.2}];
 const methods=[{id:"sum"},{id:"role50",w:.5},{id:"extra25",lambda:.25},{id:"extra0",lambda:0}];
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
   for(const r of rs){const v=Math.min(...[0,1].map(j=>r.reduce((s,w,i)=>s+w*M[i][j],0)));if(v>lower+eps||(Math.abs(v-lower)<=eps&&(r[0]>row[0]+eps||(Math.abs(r[0]-row[0])<=eps&&r[1]>row[1]+eps)))){lower=v;row=r}}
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
  const memo=new Map(),startMemo=new Map(),finishMemo=new Map(),examples={},mixedYieldNodes=[];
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
   memo.set(key,out);return out;
  }
  const out=start([]);if(out.s[0]<2-eps||out.s[1]>out.s[0]+eps||out.s[3]<-eps||out.s[2]<-eps||out.s[2]>1+eps)throw Error("root invariants");
  if(stop==="D016"&&out.s[3]>=T+h+eps)throw Error("extra required");
  if(stop==="fixed2"&&(Math.abs(out.s[0]-2)>eps||out.s[2]!==0))throw Error("fixed horizon");
  return {utilityA:out.v,stats:Object.fromEntries(names.map((k,i)=>[k,out.s[i]])),states:memo.size,examples,mixedYieldNodes};
 }

 const nearModes=["original","commonMiss","commonWait"],stops=["D016","fixed2"];
 const rows=[],tol=1e-7;
 const close=(a,b,label)=>{if(!Number.isFinite(a)||!Number.isFinite(b)||Math.abs(a-b)>tol)throw Error(label+": "+a+" vs "+b)};
 const metrics=["strictWait","strictWithdraw","strictYield","wait","withdraw","yield","innings","multiExtra","unusedTime","mixedYieldRequired","pureEvadeGapSum"];
 const compact=x=>({utilityA:x.utilityA,...Object.fromEntries(metrics.map(k=>[k,x.stats[k]]))});
 const verify=(run,ref,label)=>{close(run.utilityA,ref.utilityA,label);for(const name of names)close(run.stats[name],ref.stats[name],label+" "+name);if(run.states!==ref.states)throw Error(label+" states")};
 let regressionCases=0,swapChecks=0;
 for(const B of cfg.budgets)for(const k of kernels)for(const m of models)for(const a of methods)for(const nearMode of nearModes)for(const stop of stops){
  const kernel={...k,nearAfterMiss:nearMode==="commonWait"?k.nearAfterWait:k.nearAfterMiss,nearAfterWait:nearMode==="commonMiss"?k.nearAfterMiss:k.nearAfterWait};
  const eq=solve(B,m,a,kernel,"equilibrium",0,stop);
  const swapped=solve(B,m,a,kernel,"equilibrium",1,stop);
  close(eq.utilityA+swapped.utilityA,1,"label exchange utility");swapChecks++;
  if(nearMode==="original"){
   const ref=stop==="D016"?reference.rows.find(x=>x.B===B&&x.kernel===k.id&&x.model===m.id&&x.method===a.id)?.runs.equilibrium:
    B===22?reference.controls.find(x=>x.B===B&&x.kernel===k.id&&x.model===m.id&&x.method===a.id)?.run:null;
   if(stop==="D016"||B===22){if(!ref)throw Error("missing baseline");verify(eq,ref,"baseline "+[B,k.id,m.id,a.id,stop]);regressionCases++}
  }
  rows.push({B,kernel:k.id,model:m.id,method:a.id,nearMode,stop,...compact(eq),swappedUtilityA:swapped.utilityA});
 }
 if(rows.length!==432||regressionCases!==96||swapChecks!==432)throw Error("grid size");
 const lookup=new Map(rows.map(x=>[[x.B,x.kernel,x.model,x.method,x.nearMode,x.stop].join("|"),x]));
 const counts=(a,key)=>a.filter(x=>x[key]>eps).length;
 const maximum=(a,key)=>Math.max(...a.map(x=>x[key]));
 const summary=[];
 for(const method of methods)for(const nearMode of nearModes)for(const stop of stops){
  const a=rows.filter(x=>x.method===method.id&&x.nearMode===nearMode&&x.stop===stop);
  if(a.length!==18)throw Error("group size");
  summary.push({method:method.id,nearMode,stop,n:a.length,strictWaitCases:counts(a,"strictWait"),strictWithdrawCases:counts(a,"strictWithdraw"),strictYieldCases:counts(a,"strictYield"),maxStrictWait:maximum(a,"strictWait"),maxStrictWithdraw:maximum(a,"strictWithdraw"),maxStrictYield:maximum(a,"strictYield"),maxBias:Math.max(...a.map(x=>Math.abs(x.utilityA-.5))),maxMixedYieldRequired:maximum(a,"mixedYieldRequired")});
 }
 const summarize=a=>({n:a.length,min:Math.min(...a),max:Math.max(...a),positive:a.filter(v=>v>eps).length,negative:a.filter(v=>v< -eps).length,zero:a.filter(v=>Math.abs(v)<=eps).length});
 const contrasts=[];
 const get=(x,near,stop)=>lookup.get([x.B,x.kernel,x.model,x.method,near,stop].join("|"));
 for(const method of methods)for(const common of ["commonMiss","commonWait"])for(const metric of ["strictWait","strictWithdraw","strictYield","utilityA"]){
  const anchor=rows.filter(x=>x.method===method.id&&x.nearMode==="original"&&x.stop==="D016");
  const stopOriginal=anchor.map(x=>x[metric]-get(x,"original","fixed2")[metric]);
  const stopCommon=anchor.map(x=>get(x,common,"D016")[metric]-get(x,common,"fixed2")[metric]);
  const kernelD016=anchor.map(x=>x[metric]-get(x,common,"D016")[metric]);
  const kernelFixed2=anchor.map(x=>get(x,"original","fixed2")[metric]-get(x,common,"fixed2")[metric]);
  const interaction=stopOriginal.map((v,i)=>v-stopCommon[i]);
  interaction.forEach((v,i)=>close(v,kernelD016[i]-kernelFixed2[i],"contrast identity"));
  contrasts.push({method:method.id,common,metric,stopOriginal:summarize(stopOriginal),stopCommon:summarize(stopCommon),kernelD016:summarize(kernelD016),kernelFixed2:summarize(kernelFixed2),interaction:summarize(interaction)});
 }
 // Fixed two innings: all budgets must yield identical utility and incentive statistics.
 for(const x of rows.filter(x=>x.stop==="fixed2"&&x.B!==14)){
  const y=lookup.get([14,x.kernel,x.model,x.method,x.nearMode,x.stop].join("|"));
  for(const key of ["utilityA",...metrics.filter(k=>k!=="unusedTime")])close(x[key],y[key],"fixed2 budget independence "+key);
  close(x.unusedTime-y.unusedTime,x.B-14,"fixed2 unused time");
 }
 return {cfg,models,methods,kernels,nearModes,stops,validation:{rows:rows.length,baselineRegressionCases:regressionCases,labelExchangeChecks:swapChecks,tolerance:tol},summary,contrasts,rows};
}

import {readFileSync} from "node:fs";
const reference=JSON.parse(readFileSync(new URL("../strategic-scoring-game/results.json",import.meta.url),"utf8"));
console.log(JSON.stringify(runIsolation(reference),null,2));
