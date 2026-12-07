import {teams,limits,key,roots,actions,kernel,edges,sum} from "../three-team-agreement-reachability/solve.mjs";
import {terminal} from "../three-team-continuation/solve.mjs";
import {inspect,mixed} from "../three-team-mixed-equilibria/mixed.mjs";
import {strictHunterAction} from "../three-team-short-cycle/solve.mjs";
const tol=1e-10,zeros=()=>[0,0,0],den=16384;
const close=(a,b)=>{if(!Number.isFinite(a)||!Number.isFinite(b)||Math.abs(a-b)>1e-9)throw Error("invariant "+a+" vs "+b);};
export function choose(payoffs,a,i,selection){
 const sizes=teams.map(j=>Math.max(...a.map(x=>x[j]))+1),h=teams.filter(j=>j!==i);
 const eq=a.map((_,m)=>m).filter(m=>a.every((x,k)=>{const ids=teams.filter(j=>x[j]!==a[m][j]);return ids.length!==1||payoffs[k][ids[0]]-payoffs[m][ids[0]]<=1e-12;}));
 if(eq.length){
  const intensity=m=>sum(h.map(j=>a[m][j]));
  const chosen=eq.reduce((b,m)=>selection==="pursue"?intensity(m)>intensity(b)?m:b:intensity(m)<intensity(b)?m:b,eq[0]);
  const p=sizes.map((k,j)=>Array.from({length:k},(_,l)=>Number(l===a[chosen][j])));
  return {p,checked:inspect(payoffs,a,p),pureCount:eq.length,candidateCount:0};
 }
 const z=mixed(payoffs,a,{tol,selection,runner:i});
 return {p:z.chosen.p,checked:z.chosen,pureCount:0,candidateCount:z.candidateCount};
}
export function evaluate(c,{budget=limits,clock=()=>Date.now(),rss=()=>null,onProgress=()=>{},onState=null}={}){
 if(!["roleRank","roleWin","sumRank","sumWin"].includes(c.objective)||!["pursue","wait"].includes(c.selection))throw Error("invalid strategy config");
 if(onState!==null&&typeof onState!=="function")throw Error("invalid onState");
 const initial=roots(c),constant=c.objective.endsWith("Rank")?1.5:1;
 for(const k of Object.keys(limits))if(!Number.isFinite(budget[k])||budget[k]<=0)throw Error("invalid budget "+k);
 const start=clock(),memo=new Map(),seen=new Set(),terminals=new Map(),totals={states:0,terminalStates:0,edges:0,expanded:0,workEdges:0,maxRssMiB:null,zeroPure:0,multiplePure:0,mixedStates:0,maxRegret:0,strictDelayStates:0,strictWaitStates:0,delayExample:null,waitExample:null,mixedExample:null};
 let stage="backward";
 const progress=()=>({...totals,stage,elapsedMs:Math.max(0,clock()-start)});
 const stop=(reason,witness)=>{const e=Error(reason);e.unresolved=true;e.witness=witness;throw e;};
 function guard(){const m=rss();if(m!==null){if(!Number.isFinite(m)||m<0)throw Error("invalid RSS");totals.maxRssMiB=Math.max(totals.maxRssMiB??0,m);if(m>=budget.rssMiB)stop("rss");}if(clock()-start>=budget.ms)stop("time");}
 function reserve(){if(seen.size+terminals.size>=budget.states)stop("states");}
 const cached=Object.fromEntries([1,2].map(cap=>[cap,teams.map(i=>actions(i,cap).map(a=>({a,events:kernel(i,a,c.mode,cap)})))]));
 function terminalUtility(s){
  const k=JSON.stringify([s.t,s.n,s.R,s.H,s.P]);let u=terminals.get(k);if(!u){if(stage!=="backward")throw Error("missing terminal");reserve();u=terminal(s.n,s.R,s.H,c.objective).map(x=>Number(x)/12);terminals.set(k,u);totals.terminalStates=terminals.size;}return u;
 }
 function transition(s,m){
  const {a,events}=cached[s.cap][s.i][m],out=edges(c,s,a,events);
  for(const o of out){if(totals.workEdges>=budget.edges)stop("edges");totals.workEdges++;if(stage==="backward")totals.edges++;}
  return out;
 }
 // Sum over single/dual-success labels for the utility calculation only, retaining event identities in forward.
 function utilityEdges(s,m){
  const out=new Map();for(const o of transition(s,m)){const k=JSON.stringify([o.L,o.c,o.state?key(o.state):JSON.stringify([o.terminal.t,o.terminal.n,o.terminal.R,o.terminal.H,o.terminal.P])]);const old=out.get(k);if(old)old.w+=o.w;else out.set(k,{...o});}return out.values();
 }
 function solve(s){
  const k=key(s),old=memo.get(k);if(old)return old;
  guard();reserve();seen.add(k);totals.states=seen.size;
  const a=cached[s.cap][s.i].map(x=>x.a),h=teams.filter(j=>j!==s.i);
  const win=[],rank=[],prefix=c.objective.startsWith("sum")?"sum":"role";
  const payoffs=a.map((_,m)=>{const u=zeros(),w=zeros(),r=zeros();for(const o of utilityEdges(s,m)){const child=o.state?solve(o.state):null,cu=child?child.u:terminalUtility(o.terminal);for(const j of teams)u[j]+=o.w/den*cu[j];
   if(onState){const cw=child?child.win:terminal(o.terminal.n,o.terminal.R,o.terminal.H,prefix+"Win").map(x=>Number(x)/12),cr=child?child.rank:terminal(o.terminal.n,o.terminal.R,o.terminal.H,prefix+"Rank").map(x=>Number(x)/12);for(const j of teams){w[j]+=o.w/den*cw[j];r[j]+=o.w/den*cr[j];}}
  }close(sum(u),constant);if(onState){close(sum(w),1);close(sum(r),1.5);win.push(w.map(x=>Math.min(1,Math.max(0,x))));rank.push(r.map(x=>Math.min(1,Math.max(0,x))));}return u;});
  let z;try{z=choose(payoffs,a,s.i,c.selection);}catch(e){if(String(e).includes("no verified mixed candidate"))stop("mixed-search",{state:s,payoffs});throw e;}
  guard();const {p,checked,pureCount,candidateCount}=z;
  if(checked.maxRegret>tol)stop("local-regret",{state:s,payoffs,p,regret:checked.regret});
  const weights=a.map(x=>x.reduce((w,k,j)=>w*p[j][k],1));close(sum(weights),1);
  const v={s,u:checked.utility,p,weights,actionValues:checked.actionValues,mixed:!pureCount};
  for(const [act,count,example] of [[1,"strictDelayStates","delayExample"],[0,"strictWaitStates","waitExample"]]){
   if(s.cap===1&&act===1)continue;
   const j=h.find(j=>p[j][act]>0&&strictHunterAction(s.cap,act,checked.actionValues[j],tol));
   if(j!==undefined){totals[count]++;if(!totals[example])totals[example]={state:s,team:j,p,actionValues:checked.actionValues,gain:checked.actionValues[j][act]-checked.actionValues[j][s.cap]};}
  }
  if(!pureCount&&!totals.mixedExample)totals.mixedExample={state:s,p,payoffs,candidateCount,regret:checked.regret};
  if(onState){v.win=teams.map(j=>sum(weights.map((w,m)=>w*win[m][j])));v.rank=teams.map(j=>sum(weights.map((w,m)=>w*rank[m][j])));onState(JSON.parse(JSON.stringify({state:s,actions:a,policy:p,payoffs,win,rank,runner:s.i})));}
  memo.set(k,v);totals.expanded++;totals.zeroPure+=Number(!pureCount);totals.multiplePure+=Number(pureCount>1);totals.mixedStates+=Number(!pureCount);totals.maxRegret=Math.max(totals.maxRegret,checked.maxRegret);
  if(totals.expanded%256===0)onProgress(progress());return v;
 }
 try{
  const utility=zeros();for(const s of initial){const v=solve(s);for(const j of teams)utility[j]+=v.u[j]/3;}
  // Independently optimize entire future unilateral policy, children already before parents in memo.
  stage="best-response";let maxSubgameRegret=0;
  for(const v of memo.values()){
   guard();const s=v.s,a=cached[s.cap][s.i].map(x=>x.a),values=teams.map(j=>Array(j===s.i||s.cap===1?2:3).fill(0));
   for(let m=0;m<a.length;m++){
    const weights=teams.map(j=>teams.reduce((w,k)=>j===k?w:w*v.p[k][a[m][k]],1));if(!weights.some(w=>w>0))continue;
    for(const o of utilityEdges(s,m)){const child=o.state?memo.get(key(o.state)).br:terminalUtility(o.terminal);if(!child)throw Error("BR topological order");for(const j of teams)values[j][a[m][j]]+=weights[j]*o.w/den*child[j];}
   }
   v.br=values.map(x=>Math.max(...x));for(const j of teams)maxSubgameRegret=Math.max(maxSubgameRegret,v.br[j]-v.u[j]);
   if(maxSubgameRegret>1e-8)stop("global-regret",{state:s,utility:v.u,bestResponse:v.br});
  }
  stage="forward";
  const buckets=Array.from({length:c.B},()=>new Map());
  const add=(s,p,seen)=>{const k=key(s)+":"+seen,old=buckets[s.t].get(k);if(old)old.p+=p;else buckets[s.t].set(k,{s,p,seen});};
  for(const s of initial)add(s,1/3,0);
  const forward={mass:0,innings:0,unused:0,active:0,captures:0,extra:0,unequal:0,strictDelayProbability:0,strictWaitProbability:0,mixedProbability:0,shortProbability:0,shortInnings:0,plannedRunner:zeros(),actualRunner:zeros(),missionAttempts:0,missionSuccess:0,utility:zeros(),waitInnings:0,delayInnings:0,waitingPartnerPoints:zeros(),partnerPoints:zeros(),R:zeros(),H:zeros(),simultaneous:0,strictWaitingPartnerPoints:zeros(),waitCaptureProbability:0};
  for(let t=c.B-1;t>=2;t--)for(const {s,p,seen} of buckets[t].values()){
   guard();const v=memo.get(key(s));if(!v)throw Error("missing state");forward.innings+=p;forward.shortInnings+=p*Number(s.cap===1);forward.plannedRunner[s.i]+=p*s.cap;
   for(let m=0;m<v.weights.length;m++){if(!v.weights[m])continue;const a=cached[s.cap][s.i][m].a,h=teams.filter(j=>j!==s.i),mass=p*v.weights[m];
    forward.missionAttempts+=mass*a[s.i];forward.waitInnings+=mass*Number(h.some(j=>a[j]===0));forward.delayInnings+=mass*Number(s.cap===2&&h.some(j=>a[j]===1));
    const delay=s.cap===2&&h.some(j=>a[j]===1&&strictHunterAction(s.cap,1,v.actionValues[j],tol));
    const wait=h.some(j=>a[j]===0&&strictHunterAction(s.cap,0,v.actionValues[j],tol));
    for(const o of transition(s,m)){
     const w=mass*o.w/den;let mask=seen|Number(delay)|2*Number(wait)|4*Number(v.mixed);
     forward.active+=w*o.L;forward.actualRunner[s.i]+=w*o.L;forward.missionSuccess+=w*Number(a[s.i]===1&&o.c===null);forward.captures+=w*Number(o.c!==null);forward.simultaneous+=w*Number(o.hit.length===2);
     if(o.c!==null){const j=h.find(j=>j!==o.c),g=o.gain[j]/20;forward.partnerPoints[j]+=w*g;if(a[j]===0){mask|=8;forward.waitingPartnerPoints[j]+=w*g;if(strictHunterAction(s.cap,0,v.actionValues[j],tol))forward.strictWaitingPartnerPoints[j]+=w*g;}}
     if(o.state){add(o.state,w,mask);continue;}
     const y=o.terminal;forward.mass+=w;forward.shortProbability+=w*Number(s.cap===1);forward.unused+=w*y.t;forward.extra+=w*Number(sum(y.n)>3);forward.unequal+=w*Number(y.n.some(x=>x!==y.n[0]));
     forward.strictDelayProbability+=w*Number(Boolean(mask&1));forward.strictWaitProbability+=w*Number(Boolean(mask&2));forward.mixedProbability+=w*Number(Boolean(mask&4));forward.waitCaptureProbability+=w*Number(Boolean(mask&8));
     const u=terminalUtility(y);for(const j of teams){forward.utility[j]+=w*u[j];forward.R[j]+=w*y.R[j]/20;forward.H[j]+=w*y.H[j]/20;}
    }
   }
  }
  close(forward.mass,1);close(forward.active+forward.innings+forward.unused+1,c.B);close(sum(utility),constant);for(const j of teams)close(forward.utility[j],utility[j]);close(sum(forward.actualRunner),forward.active);
  if(c.model!=="M0")for(const x of forward.plannedRunner)close(x,forward.plannedRunner[0]);close(forward.shortInnings,3*forward.shortProbability);
  guard();return {...c,status:"verified",...progress(),maxSubgameRegret,utility,forward};
 }catch(e){if(!e.unresolved)throw e;const {states,terminalStates,edges,expanded,workEdges,maxRssMiB}=totals;return {...c,status:"unresolved",reason:e.message,stage,countsAreLowerBounds:true,states,terminalStates,edges,expanded,workEdges,maxRssMiB,elapsedMs:Math.max(0,clock()-start),...(e.witness?{witness:e.witness}:{})};}
}
export function configs(Bs=[13,16]){return Bs.flatMap(B=>["M0","M1","M2"].flatMap(model=>[0,2,3,5].flatMap(share=>["pursue","wait"].map(selection=>({B,model,share,bonus:1,mode:"asymmetric",simultaneous:"attributed",objective:"roleRank",selection})))));}
export function deterministic(x){const {elapsedMs,maxRssMiB,...rest}=x;return rest;}
