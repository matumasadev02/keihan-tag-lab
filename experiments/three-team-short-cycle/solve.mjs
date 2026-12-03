import {profiles,terminal} from "../three-team-continuation/solve.mjs";
import {inspect,mixed} from "../three-team-mixed-equilibria/mixed.mjs";
import {kernelSensitivity} from "../three-team-incentive-sensitivity/solve.mjs";
export function nextCap(t,policy,completed){
 if(policy==="fixed-three"&&completed>=3)return 0;
 if(t>=9)return 2;
 if(policy==="short-tail"&&completed>=3&&t>=6)return 1;
 return 0;
}

export function shortKernel(runner,action,mode,cap){
 if(cap===2)return kernelSensitivity(runner,action,mode);
 const [j,k]=[0,1,2].filter(i=>i!==runner),m=action[runner],v={low:[1,2,1,2],symmetric:[2,4,2,4],asymmetric:[2,4,4,6],high:[4,6,4,6]}[mode];
 if(cap!==1||!v)throw Error("invalid short kernel");
 const p=action[j]?v[m]:0,q=action[k]?v[2+m]:0;
 return [{L:1,c:j,w:64*(2*p*(8-q)+p*q)},{L:1,c:k,w:64*(2*(8-p)*q+p*q)},{L:1,c:null,w:128*(8-p)*(8-q)}].filter(o=>o.w>0);
}
// Compare only feasible non-immediate hunter actions against the cap-specific immediate action.
export function strictHunterAction(cap,action,values,tol=1e-10){
 const immediate=cap===1?1:cap===2?2:null;
 if(immediate===null||values.length!==immediate+1||values.some(v=>!Number.isFinite(v)))throw Error("invalid hunter action values");
 if(action!==0&&!(cap===2&&action===1))return false;
 return values[action]>values[immediate]+tol;
}

export function evaluateShort({B,policy,priority,bonus,mode,objective,selection,reward}){
 const teams=[0,1,2],sum=a=>a.reduce((s,x)=>s+x,0);
 if(![10,13,16,19].includes(B)||!["cycle-captor","short-tail","fixed-three"].includes(policy)||!["fixed","prorated"].includes(reward)||!["captor","uniform"].includes(priority)||![0,1,2].includes(bonus)||!["low","symmetric","asymmetric","high"].includes(mode)||!["sumRank","sumWin","roleRank","roleWin"].includes(objective)||!["pursue","wait","runner-first"].includes(selection))throw Error("invalid config");
 const act=[null,teams.map(()=>Array.from({length:8},(_,m)=>teams.map(j=>(m>>j)&1))),teams.map(profiles)];
 const kern=act.map((a,cap)=>a&&teams.map(i=>a[i].map(x=>shortKernel(i,x,mode,cap))));
 const memo=new Map(),key=s=>JSON.stringify([s.t,s.i,s.n,s.R,s.H,s.cap,s.P]);
 const constant=objective.endsWith("Rank")?1.5:1;
 const tol=1e-10;
 const totals={states:0,zeroPure:0,multiplePure:0,mixedStates:0,maxRegret:0,examples:[],strictDelayStates:0,strictWaitStates:0,delayExample:null,waitExample:null};
 function edges(s,m){
  const {t,i,n,R,H,cap,P}=s,N=sum(n),a=act[cap][i][m],h=teams.filter(j=>j!==i),out=[];
  for(const {L,c,w} of kern[cap][i][m]){
   const t2=t-L-1,n2=[...n],R2=[...R],H2=[...H],P2=[...P];n2[i]++;P2[i]+=cap;R2[i]+=2*L+(c===null&&a[i]===1?bonus*(reward==="fixed"?2:cap):0);if(c!==null)H2[c]+=3*(reward==="fixed"?2:cap); const cap2=(N+1)%3===0?nextCap(t2,policy,N+1):cap;
   if(!cap2){if(n2.some(x=>x!==(N+1)/3)||P2.some(x=>x!==P2[0]))throw Error("unequal opportunity");out.push({w:2*w,L,c,t2,P2,terminal:terminal(n2,R2,H2,objective).map(x=>Number(x)/12)});continue;}
   const threshold=Math.floor((N+1)/3),un=h.filter(j=>n2[j]===threshold),cand=un.length?un:h,choices=priority==="captor"&&cand.includes(c)?[c]:cand;
   for(const j of choices)out.push({w:2*w/choices.length,L,c,t2,state:{t:t2,i:j,n:n2,R:R2,H:H2,cap:cap2,P:P2}});
  }
  if(sum(out.map(o=>o.w))!==16384)throw Error("transition mass");return out;
 }
 function solve(s){
  const k=key(s),old=memo.get(k);if(old)return old;
  const {t,i,n,cap}=s,N=sum(n),h=teams.filter(j=>j!==i),a=act[cap][i],immediate=cap===1?1:2;
  if(t<(3-N%3)*(cap+1))throw Error("reservation");
  const payoffs=a.map((_,m)=>{
   const u=[0,0,0];
   for(const o of edges(s,m)){const child=o.state?solve(o.state).u:o.terminal;for(const j of teams)u[j]+=o.w/16384*child[j];}
   if(Math.abs(sum(u)-constant)>tol)throw Error("utility mass");return u;
  });
  const sizes=teams.map(j=>j===i||cap===1?2:3),pureP=m=>sizes.map((k,j)=>Array.from({length:k},(_,l)=>Number(l===a[m][j])));
  const eq=a.map((_,m)=>m).filter(m=>a.every((x,k)=>{
   const ids=teams.filter(j=>x[j]!==a[m][j]);return ids.length!==1||payoffs[k][ids[0]]-payoffs[m][ids[0]]<=1e-12;
  }));
  let p,checked,candidateCount=0;
  if(eq.length){const chosen=eq.reduce((best,m)=>{const x=sum(h.map(j=>a[m][j])),y=sum(h.map(j=>a[best][j]));return selection==="runner-first"?payoffs[m][i]>payoffs[best][i]+1e-12?m:best:selection==="pursue"?x>y?m:best:x<y?m:best;},eq[0]);p=pureP(chosen);checked=inspect(payoffs,a,p);}
  else {let z;try{z=mixed(payoffs,a,{tol,selection:selection==="runner-first"?"pursue":selection,runner:i});}catch(e){if(String(e).includes("no verified mixed candidate")){const err=Error("unresolved mixed search");err.witness={state:s,payoffs};throw err;}throw e;}p=z.chosen.p;checked=z.chosen;candidateCount=z.candidateCount;totals.mixedStates++;totals.examples.push({state:s,p,actionValues:checked.actionValues,utility:checked.utility,regret:checked.regret,candidateCount,payoffs});}
  if(checked.maxRegret>tol)throw Error("uncertified local policy");
  const weights=a.map(x=>x.reduce((w,k,j)=>w*p[j][k],1));
  const v={u:checked.utility,p,weights,actionValues:checked.actionValues,mixed:!eq.length};
  for(const [action,count,example] of [[1,"strictDelayStates","delayExample"],[0,"strictWaitStates","waitExample"]]){
   if(cap===1&&action===1)continue;
   const j=h.find(j=>p[j][action]>0&&strictHunterAction(cap,action,checked.actionValues[j],tol));
   if(j!==undefined){totals[count]++;if(!totals[example])totals[example]={state:s,team:j,p,actionValues:checked.actionValues,gain:checked.actionValues[j][action]-checked.actionValues[j][immediate]};}
  }
  memo.set(k,v);totals.states++;totals.zeroPure+=Number(!eq.length);totals.multiplePure+=Number(eq.length>1);totals.maxRegret=Math.max(totals.maxRegret,checked.maxRegret);
  return v;
 }
 const roots=teams.map(i=>({t:B-1,i,n:[0,0,0],R:[0,0,0],H:[0,0,0],cap:2,P:[0,0,0]})),u=[0,0,0];
 for(const s of roots){const v=solve(s);for(const j of teams)u[j]+=v.u[j]/3;}
 // Forward policy mass; count state-dependent occurrences separately from support-set counts.
 const buckets=Array.from({length:B},()=>new Map());
 const add=(s,p,seen)=>{const k=key(s)+":"+seen,old=buckets[s.t].get(k);if(old)old.p+=p;else buckets[s.t].set(k,{s,p,seen});};
 for(const s of roots)add(s,1/3,0);
 const forward={mass:0,innings:0,unused:0,active:0,captures:0,extra:0,unequal:0,strictDelayProbability:0,strictWaitProbability:0,mixedProbability:0,shortProbability:0,shortInnings:0,plannedRunner:[0,0,0],actualRunner:[0,0,0],missionAttempts:0,missionSuccess:0,utility:[0,0,0]};
 for(let t=B-1;t>=2;t--)for(const {s,p,seen} of buckets[t].values()){
  const v=memo.get(key(s));if(!v)throw Error("missing state");forward.innings+=p;forward.shortInnings+=p*Number(s.cap===1);forward.plannedRunner[s.i]+=p*s.cap;
  for(let m=0;m<v.weights.length;m++){if(!v.weights[m])continue;const a=act[s.cap][s.i][m],h=teams.filter(j=>j!==s.i);
   forward.missionAttempts+=p*v.weights[m]*a[s.i];
   const delay=s.cap===2&&h.some(j=>a[j]===1&&strictHunterAction(s.cap,1,v.actionValues[j],tol));
   const wait=h.some(j=>a[j]===0&&strictHunterAction(s.cap,0,v.actionValues[j],tol));
   const mask=seen|Number(delay)|2*Number(wait)|4*Number(v.mixed);
   for(const o of edges(s,m)){const w=p*v.weights[m]*o.w/16384;forward.active+=w*o.L;forward.actualRunner[s.i]+=w*o.L;forward.missionSuccess+=w*Number(a[s.i]===1&&o.c===null);forward.captures+=w*Number(o.c!==null);if(o.state){add(o.state,w,mask);continue;}
    forward.mass+=w;forward.shortProbability+=w*Number(s.cap===1);forward.unused+=w*o.t2;const N=sum(s.n)+1;forward.extra+=w*Number(N>3);const n=s.n.map((x,j)=>x+Number(j===s.i));forward.unequal+=w*Number(n.some(x=>x!==n[0]));forward.strictDelayProbability+=w*Number(Boolean(mask&1));forward.strictWaitProbability+=w*Number(Boolean(mask&2));forward.mixedProbability+=w*Number(Boolean(mask&4));for(const j of teams)forward.utility[j]+=w*o.terminal[j];
   }
  }
 }
 // Independently optimize a single player's entire remaining policy against the other two.
 const brMemo=new Map();
 function br(s,j){const k=key(s)+":"+j;if(brMemo.has(k))return brMemo.get(k);
  const v=memo.get(key(s)),values=Array(j===s.i||s.cap===1?2:3).fill(0);
  for(let m=0;m<act[s.cap][s.i].length;m++){const a=act[s.cap][s.i][m];let w=1;for(const k of teams)if(k!==j)w*=v.p[k][a[k]];if(!w)continue;
   for(const o of edges(s,m))values[a[j]]+=w*o.w/16384*(o.state?br(o.state,j):o.terminal[j]);
  }
  const best=Math.max(...values);brMemo.set(k,best);return best;
 }
 let maxSubgameRegret=0;
 for(const k of memo.keys()){const [t,i,n,R,H,cap,P]=JSON.parse(k),s={t,i,n,R,H,cap,P},v=memo.get(k);for(const j of teams)maxSubgameRegret=Math.max(maxSubgameRegret,br(s,j)-v.u[j]);}
 if(maxSubgameRegret>1e-8)throw Error("global best response residual");

 const close=(a,b)=>{if(!Number.isFinite(a)||Math.abs(a-b)>1e-9)throw Error("forward mismatch "+a+" "+b);};
 close(forward.mass,1);close(forward.active+forward.innings+forward.unused+1,B);for(const j of teams)close(forward.utility[j],u[j]);
 for(const x of forward.plannedRunner)close(x,forward.plannedRunner[0]);close(sum(forward.actualRunner),forward.active);close(forward.shortInnings,3*forward.shortProbability);return {B,policy,priority,bonus,mode,objective,selection,reward,status:"verified",...totals,maxSubgameRegret,utility:u,forward};
}


export function configs(){const rows=[];for(const B of [13,16,19])for(const priority of ["captor","uniform"])for(const selection of ["pursue","wait"])for(const [policy,reward] of [["cycle-captor","fixed"],["fixed-three","fixed"],["short-tail","fixed"],["short-tail","prorated"]])rows.push({B,policy,priority,bonus:1,mode:"asymmetric",objective:"roleRank",selection,reward});return rows;}
export function runGrid(){return configs().map(c=>{try{return evaluateShort(c);}catch(e){if(!e.witness)throw e;return {...c,status:"unresolved",witness:e.witness};}});}
