// Finite stochastic game; no dependencies or random seed. Unadopted research model.
function runStrategic(){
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
 const rows=[],controls=[];
 for(const B of cfg.budgets)for(const k of kernels)for(const m of models)for(const a of methods){
  const runs=Object.fromEntries(modes.map(mode=>[mode,solve(B,m,a,k,mode)]));
  const f=runs.fixed.utilityA,lo=runs.B_opt.utilityA,hi=runs.A_opt.utilityA,v=runs.equilibrium.utilityA;
  if(lo>f+1e-7||f>hi+1e-7||lo>v+1e-7||v>hi+1e-7)throw Error("best response bracket");
  rows.push({B,kernel:k.id,model:m.id,method:a.id,runs});
  if(B===22){const eq=solve(B,m,a,k,"equilibrium",0,"fixed2");controls.push({B,kernel:k.id,model:m.id,method:a.id,run:eq});}
 }
 const m=models[1],a=methods[1],k=kernels[0],B=22;
 const ref=rows.find(r=>r.B===B&&r.kernel===k.id&&r.model===m.id&&r.method===a.id);
 const swapped=Object.fromEntries(modes.map(mode=>[mode,solve(B,m,a,k,mode,1).utilityA]));
 for(const mode of modes){const counterpart=mode==="A_opt"?"B_opt":mode==="B_opt"?"A_opt":mode;if(Math.abs(swapped[mode]+ref.runs[counterpart].utilityA-1)>1e-7)throw Error("label symmetry")}
 const mixedNodes=rows.flatMap(r=>r.runs.equilibrium.mixedYieldNodes);
 const mixedByMethod=methods.map(a=>{const group=rows.filter(r=>r.method===a.id).map(r=>r.runs.equilibrium);return {method:a.id,nodes:group.reduce((s,r)=>s+r.mixedYieldNodes.length,0),casesWithNodes:group.filter(r=>r.mixedYieldNodes.length).length,casesWithPositiveExpectedVisits:group.filter(r=>r.stats.mixedYieldRequired>eps).length,maxExpectedVisits:Math.max(...group.map(r=>r.stats.mixedYieldRequired)),maxExpectedLocalGapSum:Math.max(...group.map(r=>r.stats.pureEvadeGapSum))}});
 if(mixedNodes.length!==22||mixedNodes.some(n=>!n.requiredMixed)||mixedByMethod.map(x=>x.casesWithNodes).join(",")!=="3,0,2,0"||mixedByMethod.map(x=>x.casesWithPositiveExpectedVisits).join(",")!=="3,0,2,0")throw Error("review mixed-node regression");
 if(controls.some(r=>r.run.mixedYieldNodes.length!==0||r.run.stats.mixedYieldRequired!==0))throw Error("fixed2 mixed control");
 const mixedDiagnostics={nodes:mixedNodes.length,minPureEvadeGap:Math.min(...mixedNodes.map(n=>n.pureEvadeGap)),maxPureEvadeGap:Math.max(...mixedNodes.map(n=>n.pureEvadeGap)),minPureYieldGap:Math.min(...mixedNodes.map(n=>n.pureYieldGap)),byMethod:mixedByMethod};
 return {cfg,models,methods,kernels,modes,rows,controls,validation:{mixed:test,pure,swap:{B,kernel:k.id,model:m.id,method:a.id,swapped},cases:rows.length,controls:controls.length},mixedDiagnostics};
}
console.log(JSON.stringify(runStrategic(), null, 2));
