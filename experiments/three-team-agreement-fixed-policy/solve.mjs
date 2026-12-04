import {teams,limits,roots,edges,split,sum} from "../three-team-agreement-reachability/solve.mjs";
import {terminal} from "../three-team-continuation/solve.mjs";
export const shares=[0,2,3,5];
export const policies=["evade-both","mission-both","lower-waits","upper-waits"];
const zeros=()=>[0,0,0];
export function action(s,policy){
 if(!policies.includes(policy))throw Error("invalid fixed policy");
 const h=teams.filter(j=>j!==s.i),a=teams.map(j=>j===s.i?Number(policy==="mission-both"):s.cap);
 if(policy==="lower-waits")a[h[0]]=0;
 if(policy==="upper-waits")a[h[1]]=0;
 return a;
}
const close=(a,b)=>{if(!Number.isFinite(a)||!Number.isFinite(b)||Math.abs(a-b)>1e-9)throw Error("invariant "+a+" vs "+b);};
const key=(s,C)=>JSON.stringify([s.t,s.i,s.n,s.R,s.H,s.cap,s.P,C]);
const tkey=(s,C)=>JSON.stringify([s.t,s.n,s.R,s.H,s.P,C]);
export function scoreVector(n,R,H){
 const N=sum(n);return teams.map(i=>(R[i]/n[i]+H[i]/(N-n[i]))/40);
}
const winners=u=>u.map((v,j)=>v>0?j:null).filter(v=>v!==null);
const different=(a,b)=>a.some((v,i)=>v!==b[i]);
const empty=()=>({mass:0,R:zeros(),H:zeros(),total:zeros(),roleScore:zeros(),roleScoreSecond:zeros(),totalSecond:zeros(),sumRank:zeros(),sumWin:zeros(),roleRank:zeros(),roleWin:zeros(),roleSoloWin:zeros(),roleTieProbability:0,acrossRoleVariance:0,acrossTotalVariance:0,roleRankingChange:0,roleWinnerChange:0,sumRankingChange:0,sumWinnerChange:0});
const common=()=>({mass:0,innings:0,active:0,unused:0,captures:0,simultaneous:0,missionAttempts:0,missionSuccess:0,shortInnings:0,unequal:0,runnerInnings:zeros(),plannedRunner:zeros(),captorPoints:zeros(),partnerPool:zeros(),waitingPartnerPool:zeros()});
function variance(a){const m=sum(a)/3;return sum(a.map(x=>(x-m)**2))/3;}
function addTerminal(m,s,C,share,p){
 // H and C are respectively the integer raw capture and counterparty pools on the SAME trajectory.
 const H=s.H.map((v,j)=>(v*(10-share)+C[j]*share)/10);
 if(H.some(v=>!Number.isSafeInteger(v)||v<0)||sum(H)!==sum(s.H))throw Error("paired share conservation");
 const R=s.R,role=scoreVector(s.n,R,H),total=R.map((v,j)=>(v+H[j])/20);
 const objective={};for(const k of ["sumRank","sumWin","roleRank","roleWin"])objective[k]=terminal(s.n,R,H,k).map(x=>Number(x)/12);
 const base={};for(const k of ["sumRank","sumWin","roleRank","roleWin"])base[k]=terminal(s.n,R,s.H,k).map(x=>Number(x)/12);
 for(const j of teams){
  m.R[j]+=p*R[j]/20;m.H[j]+=p*H[j]/20;m.total[j]+=p*total[j];m.roleScore[j]+=p*role[j];m.roleScoreSecond[j]+=p*role[j]**2;m.totalSecond[j]+=p*total[j]**2;
  for(const k of Object.keys(objective))m[k][j]+=p*objective[k][j];
  m.roleSoloWin[j]+=p*Number(objective.roleWin[j]===1);
 }
 m.mass+=p;m.roleTieProbability+=p*Number(winners(objective.roleWin).length>1);
 m.acrossRoleVariance+=p*variance(role);m.acrossTotalVariance+=p*variance(total);
 m.roleRankingChange+=p*Number(different(objective.roleRank,base.roleRank));m.roleWinnerChange+=p*Number(different(winners(objective.roleWin),winners(base.roleWin))||winners(objective.roleWin).length!==winners(base.roleWin).length);
 m.sumRankingChange+=p*Number(different(objective.sumRank,base.sumRank));m.sumWinnerChange+=p*Number(different(winners(objective.sumWin),winners(base.sumWin))||winners(objective.sumWin).length!==winners(base.sumWin).length);
}
function meanObjects(xs){
 const out={};for(const k of Object.keys(xs[0]))out[k]=Array.isArray(xs[0][k])?teams.map(j=>sum(xs.map(x=>x[k][j]))/xs.length):sum(xs.map(x=>x[k]))/xs.length;return out;
}
function finalize(m){
 const {roleScoreSecond,totalSecond,...x}=m;
 x.roleScoreVariance=roleScoreSecond.map((v,j)=>Math.max(0,v-m.roleScore[j]**2));x.totalVariance=totalSecond.map((v,j)=>Math.max(0,v-m.total[j]**2));
 close(m.mass,1);close(sum(m.roleRank),1.5);close(sum(m.sumRank),1.5);close(sum(m.roleWin),1);close(sum(m.sumWin),1);close(sum(m.roleSoloWin)+m.roleTieProbability,1);
 return x;
}
export function evaluate(c,{budget=limits,clock=()=>Date.now(),rss=()=>null,onProgress=()=>{}}={}){
 if(!policies.includes(c.policy)||c.share!==undefined||c.simultaneous!=="attributed")throw Error("invalid paired experiment");
 const zero={B:c.B,model:c.model,mode:c.mode,bonus:c.bonus,share:0,simultaneous:c.simultaneous},initial=roots(zero);
 for(const k of Object.keys(limits))if(!Number.isFinite(budget[k])||budget[k]<=0)throw Error("invalid budget "+k);
 const start=clock(),counts={states:0,terminalStates:0,edges:0,expanded:0,maxRssMiB:null};
 const progress=()=>({...counts,elapsedMs:Math.max(0,clock()-start)});
 const stop=reason=>{const e=Error(reason);e.limit=true;throw e;};
 function guard(){const m=rss();if(m!==null){if(!Number.isFinite(m)||m<0)throw Error("invalid RSS");counts.maxRssMiB=Math.max(counts.maxRssMiB??0,m);if(m>=budget.rssMiB)stop("rss");}if(clock()-start>=budget.ms)stop("time");}
 function reserve(){if(counts.states+counts.terminalStates>=budget.states)stop("states");}
 const cases=[],byShare=shares.map(()=>[]);
 try{
  for(const root of initial){
   const buckets=Array.from({length:c.B},()=>new Map()),ends=new Map(),f=common(),ms=shares.map(empty);
   function add(s,C,p,done){
    const map=done?ends:buckets[s.t],k=done?tkey(s,C):key(s,C),old=map.get(k);
    if(old){old.p+=p;return;}reserve();map.set(k,{s,C,p});counts[done?"terminalStates":"states"]++;
   }
   guard();add(root,zeros(),1,false);
   for(let t=c.B-1;t>=2;t--)for(const {s,C,p} of buckets[t].values()){
    guard();const a=action(s,c.policy),h=teams.filter(j=>j!==s.i);
    f.innings+=p;f.runnerInnings[s.i]+=p;f.plannedRunner[s.i]+=p*s.cap;f.shortInnings+=p*Number(s.cap===1);f.missionAttempts+=p*a[s.i];
    for(const o of edges(zero,s,a)){
     if(counts.edges>=budget.edges)stop("edges");counts.edges++;
     const w=p*o.w/16384,C2=[...C],target=o.state??o.terminal;
     f.active+=w*o.L;f.captures+=w*Number(o.c!==null);f.simultaneous+=w*Number(o.hit.length===2);f.missionSuccess+=w*Number(o.c===null&&a[s.i]===1);
     if(o.c!==null){
      const partner=h.find(j=>j!==o.c),Q=30*s.cap;
      C2[partner]+=Q;f.captorPoints[o.c]+=w*Q/20;f.partnerPool[partner]+=w*Q/20;if(a[partner]===0)f.waitingPartnerPool[partner]+=w*Q/20;
     }
     add(target,C2,w,!o.state);
    }
    counts.expanded++;if(counts.expanded%256===0)onProgress(progress());
   }
   for(const {s,C,p} of ends.values()){
    guard();f.mass+=p;f.unused+=p*s.t;f.unequal+=p*Number(s.n.some(v=>v!==s.n[0]));close(sum(C),sum(s.H));
    for(let j=0;j<shares.length;j++)addTerminal(ms[j],s,C,shares[j],p);
   }
   close(f.mass,1);close(f.active+f.innings+f.unused+1,c.B);close(sum(f.runnerInnings),f.innings);close(sum(f.captorPoints),sum(f.partnerPool));
   for(let j=0;j<shares.length;j++){const m=ms[j];finalize(m);close(sum(m.H),sum(f.captorPoints));byShare[j].push(m);}
   cases.push({initial:root.i,common:f,rows:ms.map((m,j)=>({share:shares[j],...finalize(m)}))});
  }
  const physical=meanObjects(cases.map(x=>x.common)),rows=shares.map((share,j)=>{
   const m=finalize(meanObjects(byShare[j])),partnerPoints=physical.partnerPool.map(v=>v*share/10),waitingPartnerPoints=physical.waitingPartnerPool.map(v=>v*share/10);
   for(const i of teams)close(m.H[i],physical.captorPoints[i]*(10-share)/10+partnerPoints[i]);
   return {share,...m,partnerPoints,waitingPartnerPoints,byInitial:cases.map(x=>({initial:x.initial,roleRank:x.rows[j].roleRank,roleWin:x.rows[j].roleWin,H:x.rows[j].H,roleScore:x.rows[j].roleScore}))};
  });
  const b=rows[0];for(const k of ["roleRankingChange","roleWinnerChange","sumRankingChange","sumWinnerChange"])close(b[k],0);
  guard();return {...c,status:"complete",...progress(),physical,rows};
 }catch(e){if(!e.limit)throw e;return {...c,status:"unresolved",reason:e.message,countsAreLowerBounds:true,...progress()};}
}
export function configs(Bs=[13,16,19]){return Bs.flatMap(B=>["M0","M1","M2"].flatMap(model=>["symmetric","asymmetric"].flatMap(mode=>policies.map(policy=>({B,model,mode,policy,bonus:1,simultaneous:"attributed"})))));}
export function deterministic(x){const {elapsedMs,maxRssMiB,...rest}=x;return rest;}
