// Whole-match action-set restrictions; unadopted research, Issue #16.
// Deterministic value-only backward induction with independently restricted teams.
function runRestrictions(reference,strategic){
 const {cfg,models,methods,kernels,nearModes,stops}=reference;
 const {T,h,b,eps,initialNear}=cfg,tol=1e-7;
 const restrictions=[{id:"noWait",mask:1},{id:"noWithdraw",mask:2},{id:"noDelay",mask:3},{id:"noYield",mask:4},{id:"standardOnly",mask:7}];
 const close=(a,b,label)=>{if(!Number.isFinite(a)||!Number.isFinite(b)||Math.abs(a-b)>tol)throw Error(label+": "+a+" vs "+b)};
 const nonnegative=(v,label)=>{if(v< -tol||!Number.isFinite(v))throw Error(label+": "+v)};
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
 const key=x=>[x.B,x.kernel,x.model,x.method,x.nearMode,x.stop].join("|");
 const refs=new Map(reference.rows.map(x=>[key(x),x]));
 const old=new Map(strategic.rows.map(x=>[[x.B,x.kernel,x.model,x.method].join("|"),x]));
 if(refs.size!==432||old.size!==72)throw Error("reference size");
 function solve(B,model,method,kernel,stop,maskA,maskB,first){
  const memo=new Map(),starts=new Map(),finishes=new Map(),masks=[maskA,maskB];
  const R=log=>B-b-log.reduce((s,L)=>s+L+h,0);
  function terminal(log){
   if(log.length<2||R(log)<0)throw Error("reservation");
   const rs=[0,0],hs=[0,0],rn=[0,0],hn=[0,0];let d=0;
   log.forEach((L,i)=>{const c=L<T?1:0,x=L/T,s=100*((1-model.q)*x+model.q*(1-c)),k=100*c*(model.beta+(1-model.beta)*(1-x)),r=(first+i)%2,g=1-r;rs[r]+=s;hs[g]+=k;rn[r]++;hn[g]++;d+=(r===0?1:-1)*(s-k)*(i>=2&&method.lambda!==undefined?method.lambda:1)});
   if(method.w!==undefined){if(rn.some(x=>!x)||hn.some(x=>!x))throw Error("missing role");d=method.w*(rs[0]/rn[0]-rs[1]/rn[1])/100+(1-method.w)*(hs[0]/hn[0]-hs[1]/hn[1])/100}
   return d>eps?1:d< -eps?0:.5;
  }
  function start(log){
   const key=log.join(",");if(starts.has(key))return starts.get(key);
   const v=R(log)<T+h||(stop==="fixed2"&&log.length===2)?terminal(log):initialNear*node(log,1,1)+(1-initialNear)*node(log,1,0);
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
 const rows=[];let swapChecks=0,baselineChecks=0,oldFixedChecks=0,oldResponseChecks=0,monotonicityChecks=0,withdrawChecks=0,solveCount=0;
 for(const B of cfg.budgets)for(const k of kernels)for(const m of models)for(const a of methods)for(const nearMode of nearModes)for(const stop of stops){
  const kernel={...k,nearAfterMiss:nearMode==="commonWait"?k.nearAfterWait:k.nearAfterMiss,nearAfterWait:nearMode==="commonMiss"?k.nearAfterMiss:k.nearAfterWait};
  const id={B,kernel:k.id,model:m.id,method:a.id,nearMode,stop},ref=refs.get(key(id));
  if(!ref)throw Error("missing reference");
  const run=(ma,mb,first)=>{solveCount++;return solve(B,m,a,kernel,stop,ma,mb,first)};
  const V=run(0,0,0);close(V,ref.utilityA,"unrestricted baseline");baselineChecks++;
  close(V+run(0,0,1),1,"unrestricted swap");swapChecks++;
  const results=restrictions.map(({id,mask})=>{
   const va=run(mask,0,0),vb=run(0,mask,0),vab=run(mask,mask,0);
   close(va+run(0,mask,1),1,"A restriction swap");close(vb+run(mask,0,1),1,"B restriction swap");close(vab+run(mask,mask,1),1,"both restriction swap");swapChecks+=3;
   const lossA=V-va,lossB=vb-V,delta=vab-V,biasDelta=Math.abs(vab-.5)-Math.abs(V-.5);
   for(const n of [lossA,lossB,vab-va,vb-vab]){nonnegative(n,"restriction partial order");monotonicityChecks++}
   return {id,va,vb,vab,lossA,lossB,delta,biasDelta};
  });
  const get=id=>results.find(x=>x.id===id);
  for(const [small,big] of [["noWait","noDelay"],["noWithdraw","noDelay"],["noDelay","standardOnly"],["noYield","standardOnly"]]){
   nonnegative(get(small).va-get(big).va,"A nested");nonnegative(get(big).vb-get(small).vb,"B nested");monotonicityChecks+=2;
  }
  // withdraw is equivalent in value to waiting until T when wait remains available;
  // this is a test for this abstract model, not a rule about real safety stops.
  for(const v of [get("noWithdraw").va,get("noWithdraw").vb,get("noWithdraw").vab]){close(v,V,"withdraw redundancy");withdrawChecks++}
  if(nearMode==="original"&&stop==="D016"){
   const x=old.get([B,k.id,m.id,a.id].join("|"));if(!x)throw Error("old missing");
   close(get("standardOnly").vab,x.runs.fixed.utilityA,"both standard = fixed");oldFixedChecks++;
   close(get("standardOnly").va,x.runs.B_opt.utilityA,"A standard = B_opt");close(get("standardOnly").vb,x.runs.A_opt.utilityA,"B standard = A_opt");oldResponseChecks+=2;
  }
  rows.push({...id,V,results});
 }
 if(rows.length!==432||solveCount!==432*32||swapChecks!==432*16||oldFixedChecks!==72||oldResponseChecks!==144)throw Error("grid counts");
 const max=(xs,f)=>Math.max(...xs.map(f)),min=(xs,f)=>Math.min(...xs.map(f));
 const summary=[];
 for(const method of methods)for(const nearMode of nearModes)for(const stop of stops)for(const restriction of restrictions){
  const a=rows.filter(x=>x.method===method.id&&x.nearMode===nearMode&&x.stop===stop).map(x=>({row:x,value:x.results.find(y=>y.id===restriction.id)}));
  const maxLoss=max(a,x=>Math.max(x.value.lossA,x.value.lossB)),maxAbsDelta=max(a,x=>Math.abs(x.value.delta));
  const label=x=>({B:x.row.B,kernel:x.row.kernel,model:x.row.model,...x.value});
  summary.push({method:method.id,nearMode,stop,restriction:restriction.id,n:a.length,
   maxLossA:max(a,x=>x.value.lossA),maxLossB:max(a,x=>x.value.lossB),maxLoss,
   lossCases:a.filter(x=>Math.max(x.value.lossA,x.value.lossB)>eps).length,
   minBothDelta:min(a,x=>x.value.delta),maxBothDelta:max(a,x=>x.value.delta),maxAbsDelta,
   minBiasDelta:min(a,x=>x.value.biasDelta),maxBiasDelta:max(a,x=>x.value.biasDelta),
   biasImproved:a.filter(x=>x.value.biasDelta< -eps).length,biasWorsened:a.filter(x=>x.value.biasDelta>eps).length,
   maxRestrictedBias:max(a,x=>Math.abs(x.value.vab-.5)),
   lossExample:label(a.find(x=>Math.max(x.value.lossA,x.value.lossB)===maxLoss)),
   deltaExample:label(a.find(x=>Math.abs(x.value.delta)===maxAbsDelta))});
 }
 // Incremental effect of removing withdraw AFTER wait has already been removed.
 const interactionRows=rows.map(x=>{
  const w=x.results.find(y=>y.id==="noWait"),d=x.results.find(y=>y.id==="noDelay"),n=x.results.find(y=>y.id==="noWithdraw");
  const additionalA=d.lossA-w.lossA,additionalB=d.lossB-w.lossB,bothDelta=d.vab-w.vab,biasDelta=d.biasDelta-w.biasDelta;
  nonnegative(additionalA,"incremental A loss");nonnegative(additionalB,"incremental B loss");
  return {B:x.B,kernel:x.kernel,model:x.model,method:x.method,nearMode:x.nearMode,stop:x.stop,additionalA,additionalB,bothDelta,biasDelta,waitLossA:w.lossA,waitLossB:w.lossB,delayLossA:d.lossA,delayLossB:d.lossB,withdrawLossA:n.lossA,withdrawLossB:n.lossB};
 });
 const interactionSummary=[];
 for(const method of methods)for(const stop of stops){
  const a=interactionRows.filter(x=>x.method===method.id&&x.stop===stop),maxAdditional=max(a,x=>Math.max(x.additionalA,x.additionalB));
  interactionSummary.push({method:method.id,stop,n:a.length,
   additionalCases:a.filter(x=>Math.max(x.additionalA,x.additionalB)>eps).length,
   additionalCasesA:a.filter(x=>x.additionalA>eps).length,additionalCasesB:a.filter(x=>x.additionalB>eps).length,
   maxAdditionalA:max(a,x=>x.additionalA),maxAdditionalB:max(a,x=>x.additionalB),maxAdditional,
   minBothDelta:min(a,x=>x.bothDelta),maxBothDelta:max(a,x=>x.bothDelta),minBiasDelta:min(a,x=>x.biasDelta),maxBiasDelta:max(a,x=>x.biasDelta),
   example:maxAdditional>eps?a.find(x=>Math.max(x.additionalA,x.additionalB)===maxAdditional):null});
 }
 const micro=rows.find(x=>x.B===22&&x.kernel==="lossy"&&x.model==="S4_H3"&&x.method==="extra25"&&x.nearMode==="original"&&x.stop==="D016").results.find(x=>x.id==="noYield");
 // The classification threshold is smaller than the general value tolerance.
 // Keep a targeted, tighter regression check on this positive micro-effect.
 if(!(micro.lossB>eps)||Math.abs(micro.lossB-7.305940580293324e-8)>1e-11)throw Error("micro loss regression");
 const interaction={threshold:eps,summary:interactionSummary,rows:interactionRows};
 return {cfg,restrictions,validation:{conditions:rows.length,solveCount,swapChecks,baselineChecks,oldFixedChecks,oldResponseChecks,monotonicityChecks,withdrawChecks,matrixChecks,tolerance:tol},interaction,summary,rows};
}


// Reproduction checks: ordinary numeric tolerance is not sufficient for thresholded effects.
function verifyReproduction(actual,expected){
 const eps=1e-9,tol=1e-7,diffTol=1e-10;
 const classify=x=>x>eps?1:x< -eps?-1:0;
 const signed=new Set(["lossA","lossB","delta","biasDelta","additionalA","additionalB","bothDelta","waitLossA","waitLossB","delayLossA","delayLossB","withdrawLossA","withdrawLossB","minBothDelta","maxBothDelta","minBiasDelta","maxBiasDelta","maxLoss","maxLossA","maxLossB","maxAbsDelta","maxAdditional","maxAdditionalA","maxAdditionalB"]);
 const counts=new Set(["n","B","mask","T","h","b","conditions","solveCount","swapChecks","baselineChecks","oldFixedChecks","oldResponseChecks","monotonicityChecks","withdrawChecks","matrixChecks","lossCases","biasImproved","biasWorsened","additionalCases","additionalCasesA","additionalCasesB"]);
 let numbers=0,classificationChecks=0,exactCountChecks=0;
 function walk(a,b,path,field){
  if(typeof b==="number"){
   if(typeof a!=="number"||!Number.isFinite(a)||!Number.isFinite(b))throw Error("numeric "+path);
   numbers++;
   if(counts.has(field)){exactCountChecks++;if(a!==b)throw Error("exact count "+path);}
   if(signed.has(field)){classificationChecks++;if(classify(a)!==classify(b)||Math.abs(a-b)>diffTol)throw Error("effect classification/value "+path);}
   else if(Math.abs(a-b)>tol)throw Error("numeric tolerance "+path);
   return;
  }
  if(b===null||typeof b!=="object"){if(a!==b)throw Error("value "+path);return;}
  if(a===null||typeof a!=="object"||Array.isArray(a)!==Array.isArray(b)||Object.keys(a).length!==Object.keys(b).length)throw Error("shape "+path);
  for(const k of Object.keys(b)){if(!Object.hasOwn(a,k))throw Error("missing "+path+"."+k);walk(a[k],b[k],path+"."+k,k);}
 }
 walk(actual,expected,"result","");
 return {numbers,classificationChecks,exactCountChecks};
}

import {readFileSync} from "node:fs";
const read=path=>JSON.parse(readFileSync(new URL(path,import.meta.url),"utf8"));
const data=runRestrictions(read("../scoring-incentive-isolation/results.json"),read("../strategic-scoring-game/results.json"));
if(process.argv.includes("--verify"))console.error("Reproduction verified:",JSON.stringify(verifyReproduction(data,read("./results.json"))));
const {rows,summary,...meta}=data;
console.log(JSON.stringify(meta).slice(0,-1)+',"summary":[\n'+summary.map(x=>JSON.stringify(x)).join(",\n")+'\n],"rows":[\n'+rows.map(x=>JSON.stringify(x)).join(",\n")+'\n]}');
