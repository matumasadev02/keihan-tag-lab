// Scoped confirmation grid proposed in #63. Research only.
const MODELS=[{id:"S1_H2",q:0,beta:0},{id:"S4_H3",q:.2,beta:.2}];
// Opt-in models; the historical grid is unchanged.
export const SCORE_MODELS=Object.freeze([{id:"S1_H2",q:0,beta:0},...[1,2,3].flatMap(n=>[{id:"S4_H3_"+n,q:n/10,beta:n/10},{id:"S1_H3_"+n,q:0,beta:n/10}])].map(Object.freeze));
// Exact integer units: one unit = 2 points on K=100, T=5, q/beta in tenths.
export function pairedScore(log,id,first=0){
 const m=SCORE_MODELS.find(x=>x.id===id);
 if(!m||![0,1].includes(first)||!Array.isArray(log)||log.length<2||log.length%2||!log.every(L=>Number.isInteger(L)&&L>=1&&L<=5))throw Error("invalid paired score");
 const q=Math.round(10*m.q),b=Math.round(10*m.beta),points=[0,0];
 for(let i=0;i<log.length;i++){const L=log[i],r=(first+i)%2,c=L<5?1:0;
  points[r]+=(10-q)*L+q*5*(1-c);
  points[1-r]+=c*(5*b+(10-b)*(5-L));
 }
 const units=points[0]-points[1];
 return {units,margin:2*units/log.length,utility:units>0?1:units<0?0:.5,points:points.map(p=>2*p/log.length)};
}
const METHODS=[{id:"sum"},{id:"role50",w:.5},{id:"extra25",lambda:.25}];
const KERNELS=[{id:"lossy",capture:[[.25,.75],[.75,1]],nearAfterMiss:[[.15,.4],[.3,.6]],nearAfterWait:[[.1,.5],[.25,.75]]},{id:"sticky",capture:[[.25,.75],[.75,1]],nearAfterMiss:[[.3,.65],[.7,.9]],nearAfterWait:[[.3,.65],[.8,.95]]}];
export function grid(){
 const rows=[];for(const p of [.25,.75])for(const a of [.25,.75])for(const B of [18,19,21])for(const model of MODELS)for(const kernel of KERNELS)for(const method of METHODS)rows.push({p,a,B,model:model.id,kernel:kernel.id,method:method.id});return rows;
}
export function evaluate(condition,nearMode="original",tie="wait",defense=false,trace=false,stopping="D016"){
 const {p:initialNear,a:level,B}=condition;
 const study=condition.scoreStudy===true;
 if(condition.scoreStudy!==undefined&&!study)throw Error("invalid score study");
 if(study&&(stopping!=="paired"||condition.method!=="role50"))throw Error("score study requires paired role50");
 const model=(study?SCORE_MODELS:MODELS).find(x=>x.id===condition.model),method=condition.method==='extra10'?{id:'extra10',lambda:.1}:METHODS.find(x=>x.id===condition.method),k=KERNELS.find(x=>x.id===condition.kernel);
 if(![.25,.5,.75].includes(initialNear)||![.25,.5,.75].includes(level)||![18,19,21,22,24,26].includes(B)||!model||!method||!k||!["original","commonMiss","commonWait"].includes(nearMode)||!["wait","withdraw"].includes(tie)||typeof defense!=="boolean"||typeof trace!=="boolean"||!["D016","paired","fixedSlots","fixed2"].includes(stopping))throw Error("invalid condition");
 const cfg={T:5,h:1,b:2,eps:1e-9,initialNear};
 const scale=p=>level<=.5?2*level*p:p+(2*level-1)*(1-p);
 const kernel={...k,capture:k.capture.map(row=>row.map(scale)),nearAfterMiss:nearMode==="commonWait"?k.nearAfterWait:k.nearAfterMiss,nearAfterWait:nearMode==="commonMiss"?k.nearAfterMiss:k.nearAfterWait};
 const stop=stopping;
 const remaining=(B,log)=>B-cfg.b-log.reduce((sum,L)=>sum+(stop==="fixedSlots"?cfg.T:L)+cfg.h,0);
 const canStart=(B,log)=>remaining(B,log)>=(stop==="paired"&&log.length%2===0?2:1)*(cfg.T+cfg.h)&&!(stop==="fixed2"&&log.length===2);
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
  const R=log=>remaining(B,log);
  const score=L=>{const c=L<T?1:0,x=L/T;return [100*((1-model.q)*x+model.q*(1-c)),100*c*(model.beta+(1-model.beta)*(1-x))]};
  function terminal(log){
   if(log.length<2||R(log)<0)throw Error("reservation");
   const rs=[0,0],hs=[0,0],rn=[0,0],hn=[0,0];let d=0;
   log.forEach((L,i)=>{const r=(first+i)%2,g=1-r,[s,k]=score(L);rs[r]+=s;hs[g]+=k;rn[r]++;hn[g]++;d+=(r===0?1:-1)*(s-k)*(i>=2&&method.lambda!==undefined?method.lambda:1)});
   if(method.w!==undefined){if(rn.some(x=>!x)||hn.some(x=>!x))throw Error("missing role");d=method.w*(rs[0]/rn[0]-rs[1]/rn[1])/100+(1-method.w)*(hs[0]/hn[0]-hs[1]/hn[1])/100}
   const stats=zero();stats[2]=log.length>=4?1:0;stats[3]=R(log);return {v:study?pairedScore(log,model.id,first).utility:d>eps?1:d< -eps?0:.5,s:stats};
  }
  function combine(terms){let v=0;const s=zero();let total=0;for(const [w,a] of terms){total+=w;v+=w*a.v;for(let i=0;i<s.length;i++)s[i]+=w*a.s[i]}if(Math.abs(total-1)>eps||v< -eps||v>1+eps)throw Error("probability");return {v,s}}
  const opt=team=>mode==="equilibrium"||mode===(team===0?"A_opt":"B_opt");
  function start(log){
   const key=log.join(",");if(startMemo.has(key))return startMemo.get(key);let out;
   if(!canStart(B,log))out=terminal(log);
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
  if((stop==="D016"||stop==="fixedSlots")&&out.s[3]>=T+h+eps)throw Error("extra required");
  if(stop==="paired"&&out.s[3]>=2*(T+h)+eps)throw Error("pair required");
  if(stop==="fixed2"&&(Math.abs(out.s[0]-2)>eps||out.s[2]!==0))throw Error("fixed horizon");
  const stats=Object.fromEntries(names.map((k,i)=>[k,out.s[i]]));
  const metrics=forward(policy,log=>terminal(log).v,R,B,kernel,stop,stats,out.v,first);
  return {utilityA:out.v,stats,metrics};
 }


 // Each event has its own marginal no-event mass; no independence assumption.
 const eventNames=["strictWait","strictWithdraw","strictYield","anyStrict","requiredMixed"];
 const gapNames=eventNames.slice(0,3),tol=1e-7;
 const zeros=()=>eventNames.map(()=>0);
 const close=(a,b,label)=>{if(!Number.isFinite(a)||!Number.isFinite(b)||Math.abs(a-b)>tol)throw Error(label+": "+a+" vs "+b)};
 const check=(p,label)=>{if(!Number.isFinite(p)||p< -tol||p>1+tol)throw Error(label+": "+p)};
 function forward(policy,terminalValue,R,B,kernel,stop,stats,utility,first){
  const flows=new Map(),rounds=[],counts=zeros(),match=zeros(),gapSums=[0,0,0],maxGap=[0,0,0],selected=[0,0,0];
  let terminalMass=0,terminalUtility=0,decisions=0,captures=0,unused=0,active=0,idle=0,oddTerminalMass=0;
  let tieMass=0,meanMargin=0,meanAbsMargin=0;const witnesses=[null,null,null];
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
   if(!canStart(B,log)){
    terminalMass+=m;terminalUtility+=m*terminalValue(log);unused+=m*R(log);
    if(study){const s=pairedScore(log,model.id,first);tieMass+=m*(s.units===0?1:0);meanMargin+=m*s.margin;meanAbsMargin+=m*Math.abs(s.margin)}
    const played=log.reduce((s,L)=>s+L,0);active+=m*played;idle+=m*(stop==='fixedSlots'?log.length*T-played:0);oddTerminalMass+=m*(log.length%2);if(stop==='paired'&&log.length%2!==0)throw Error('unpaired termination');return;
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
    if(flags[i]){counts[i]+=m;match[i]+=u[i];rd.hit[i]+=v[i];u[i]=0;v[i]=0;if(i<3){gapSums[i]+=m*gaps[i];if(trace&&(witnesses[i]===null||gaps[i]>maxGap[i]))witnesses[i]={action:gapNames[i],log:[...log],t,z,hunter:d.hunter,Rnow:d.Rnow,Rcap:d.Rcap,mass:m,gap:gaps[i],M,row,col,qH,qR};maxGap[i]=Math.max(maxGap[i],gaps[i])}}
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
  close(active+idle+h*stats.innings+unused+b,B,"clock accounting");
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
  return {...(study?{score:{tieMass,meanMargin,meanAbsMargin}}:{}),count:counts,matchProbability:match,affectedInnings:affected,gapSum:gapSums,conditionalMeanGap:gapSums.map((g,i)=>counts[i]>0?g/counts[i]:null),maxReachedGap:maxGap,byRound,...(trace?{witnesses}:{}),...(stop!=="D016"?{clock:{active,idle,oddTerminalMass}}:{})};
 }
 let matrixChecks=0;
 // Value of an m-by-n zero-sum game, 1<=m<=3 and 1<=n<=2.
 // Enumerate extreme points of the lower envelope and independently minimize the upper envelope.
 function matrixValue(M){
  matrixChecks++;
  if(M[0].length===1)return Math.max(...M.map(row=>row[0]));
  if(M.length===1)return Math.min(...M[0]);
  let lower=Math.max(...M.map(row=>Math.min(...row))),upper=Math.min(...[0,1].map(j=>Math.max(...M.map(row=>row[j]))));
  for(let i=0;i<M.length;i++)for(let j=i+1;j<M.length;j++){
   const di=M[i][0]-M[i][1],dj=M[j][0]-M[j][1],den=di-dj;
   if(den!==0){const w=-dj/den;if(w>0&&w<1)lower=Math.max(lower,Math.min(w*M[i][0]+(1-w)*M[j][0],w*M[i][1]+(1-w)*M[j][1]));
    const q=(M[i][0]-M[j][0])/den;if(q>0&&q<1)upper=Math.min(upper,Math.max(...M.map(row=>(1-q)*row[0]+q*row[1])));}
  }
  close(lower,upper,"matrix duality");return lower;
 }
 close(matrixValue([[1,0],[0,1],[.4,.4]]),.5,"mixed fixture");
 close(matrixValue([[.7,.7],[.5,.6],[.2,.3]]),.7,"pure fixture");
 close(matrixValue([[.2],[.7]]),.7,"single column fixture");
 close(matrixValue([[.4,.1]]),.1,"single row fixture");
 close(matrixValue([[.3]]),.3,"single cell fixture");
 function restrictedValue(B,model,method,kernel,stop,maskA,maskB,first){
  const memo=new Map(),starts=new Map(),finishes=new Map(),masks=[maskA,maskB];
  const R=log=>remaining(B,log);
  function terminal(log){
   if(log.length<2||R(log)<0)throw Error("reservation");
   const rs=[0,0],hs=[0,0],rn=[0,0],hn=[0,0];let d=0;
   log.forEach((L,i)=>{const c=L<T?1:0,x=L/T,s=100*((1-model.q)*x+model.q*(1-c)),k=100*c*(model.beta+(1-model.beta)*(1-x)),r=(first+i)%2,g=1-r;rs[r]+=s;hs[g]+=k;rn[r]++;hn[g]++;d+=(r===0?1:-1)*(s-k)*(i>=2&&method.lambda!==undefined?method.lambda:1)});
   if(method.w!==undefined){if(rn.some(x=>!x)||hn.some(x=>!x))throw Error("missing role");d=method.w*(rs[0]/rn[0]-rs[1]/rn[1])/100+(1-method.w)*(hs[0]/hn[0]-hs[1]/hn[1])/100}
   return study?pairedScore(log,model.id,first).utility:d>eps?1:d< -eps?0:.5;
  }
  function start(log){
   const key=log.join(",");if(starts.has(key))return starts.get(key);
   const v=!canStart(B,log)?terminal(log):initialNear*node(log,1,1)+(1-initialNear)*node(log,1,0);
   starts.set(key,v);return v;
  }
  function finish(log,L){
   const k=log.concat(L).join(",");if(finishes.has(k))return finishes.get(k);
   const v=start([...log,L]);finishes.set(k,v);return v;
  }
  function node(log,t,z){
   const k=log.join(",")+"|"+t+"|"+z;if(memo.has(k))return memo.get(k);
   const runner=(first+log.length)%2,hunter=1-runner;
   const H=[0,1,2].filter(i=>i===0||!(masks[hunter]&(1<<(i-1))));
   const Q=[0,1].filter(j=>j===0||!(masks[runner]&4));
   const M=H.map(i=>Q.map(j=>{
    let v;
    if(i===2)v=finish(log,T);
    else {
     const p=i===0?kernel.capture[z][j]:0,near=i===0?kernel.nearAfterMiss[z][j]:kernel.nearAfterWait[z][j];
     const after=t===T-1?finish(log,T):near*node(log,t+1,1)+(1-near)*node(log,t+1,0);
     v=p*finish(log,t)+(1-p)*after;
    }
    return hunter===0?v:1-v;
   }));
   const v=matrixValue(M),out=hunter===0?v:1-v;
   if(!Number.isFinite(out)||out< -tol||out>1+tol)throw Error("value bounds");
   memo.set(k,out);return out;
  }
  return start([]);
 }

 const eq=solve(B,model,method,kernel,"equilibrium",0,stop),swap=solve(B,model,method,kernel,"equilibrium",1,stop);
 close(eq.utilityA+swap.utilityA,1,"swap utility");
 for(const name of ["count","matchProbability","affectedInnings","gapSum","maxReachedGap"])eq.metrics[name].forEach((v,i)=>close(v,swap.metrics[name][i],"swap "+name));
 if(eq.metrics.byRound.length!==swap.metrics.byRound.length)throw Error("swap round count");
 eq.metrics.byRound.forEach((x,i)=>{const y=swap.metrics.byRound[i];close(x.reach,y.reach,"swap reach");x.hit.forEach((v,j)=>close(v,y.hit[j],"swap hit"));});
 if(study){close(eq.metrics.score.tieMass,swap.metrics.score.tieMass,'swap ties');close(eq.metrics.score.meanMargin,-swap.metrics.score.meanMargin,'swap margin');close(eq.metrics.score.meanAbsMargin,swap.metrics.score.meanAbsMargin,'swap abs margin');}
 const V=eq.utilityA,results=[];
 if(defense){
  close(restrictedValue(B,model,method,kernel,stop,0,0,0),V,"unrestricted value");
  close(restrictedValue(B,model,method,kernel,stop,0,0,1),swap.utilityA,"unrestricted swapped value");
  for(const [id,mask] of [["noWait",1],["noWithdraw",2],["noDelay",3],["noYield",4],["standardOnly",7]]){
   const va=restrictedValue(B,model,method,kernel,stop,mask,0,0),vb=restrictedValue(B,model,method,kernel,stop,0,mask,0),both=restrictedValue(B,model,method,kernel,stop,mask,mask,0);
   close(va+restrictedValue(B,model,method,kernel,stop,0,mask,1),1,"restricted swap A");
   close(vb+restrictedValue(B,model,method,kernel,stop,mask,0,1),1,"restricted swap B");
   close(both+restrictedValue(B,model,method,kernel,stop,mask,mask,1),1,"restricted swap both");
   if(va>V+tol||vb<V-tol||both<va-tol||both>vb+tol)throw Error("restriction monotonicity");
   results.push({id,mask,lossA:V-va,lossB:vb-V,bothDelta:both-V,bothValue:both});
  }
 }
 return {...condition,nearMode,tie,...(stop!=="D016"?{stop}:{}),utilityA:V,swappedUtilityA:swap.utilityA,stats:eq.stats,metrics:eq.metrics,defense:results,matrixChecks};
}
export function runGrid(nearMode="original",tie="wait",defense=false){
 return grid().map(c=>evaluate(c,nearMode,tie,defense));
}
