export function profiles(runner){
 const h=[0,1,2].filter(i=>i!==runner),out=[];
 for(let m=0;m<2;m++)for(let a=0;a<3;a++)for(let b=0;b<3;b++){const x=[0,0,0];x[runner]=m;x[h[0]]=a;x[h[1]]=b;out.push(x);}
 return out;
}

export function kernel(runner,action,mode="symmetric"){
 const [j,k]=[0,1,2].filter(i=>i!==runner),m=action[runner],out=[];let reach=1;
 for(let L=1;L<=2;L++){
  const p=action[j]>= (L===1?2:1)?1+m:0,q=action[k]>=(L===1?2:1)?1+m+(mode==="asymmetric"?1:0):0;
  const f=L===1?16:reach;
  out.push({L,c:j,w:2*f*p*(4-q)+f*p*q},{L,c:k,w:2*f*(4-p)*q+f*p*q});
  reach*=(4-p)*(4-q);
 }
 out.push({L:2,c:null,w:2*reach});
 if(out.reduce((v,x)=>v+x.w,0)!==512)throw Error("kernel mass");
 return out.filter(x=>x.w>0);
}

export function terminal(n,R,H,objective){
 const N=n.reduce((a,b)=>a+b,0),teams=[0,1,2];
 if(n.some(x=>x<=0||x>=N))throw Error("unplayed role");
 const scores=teams.map(i=>objective.startsWith("sum")?[BigInt(R[i]+H[i]),1n]:[BigInt(R[i])*BigInt(N-n[i])+BigInt(H[i])*BigInt(n[i]),2n*BigInt(n[i])*BigInt(N-n[i])]);
 return teams.map(i=>{const d=scores.map(([a,b])=>a*scores[i][1]-scores[i][0]*b),hi=d.filter(x=>x>0n).length,tie=d.filter(x=>x===0n).length;return BigInt(objective.endsWith("Rank")?12-6*hi-3*(tie-1):hi?0:12/tie);});
}

export function pure(payoffs,acts){
 const eq=[],regrets=[];
 for(let m=0;m<acts.length;m++){
  const u=payoffs[m],a=acts[m],g=[0n,0n,0n];
  for(let k=0;k<acts.length;k++){
   const ids=[0,1,2].filter(i=>a[i]!==acts[k][i]);if(ids.length!==1)continue;
   const i=ids[0],d=payoffs[k][i]-u[i];if(d>g[i])g[i]=d;
  }
  regrets.push(g);if(g.every(x=>x===0n))eq.push(m);
 }
 return {eq,regrets};
}

export function evaluate({B,policy,bonus,mode,objective,selection}){
 const teams=[0,1,2],sum=a=>a.reduce((s,x)=>s+x,0),pow=Array.from({length:B+1},(_,i)=>1024n**BigInt(i)),d=t=>Math.floor(t/2);
 if(![10,12,16].includes(B)||!["baseline","cycle-captor"].includes(policy)||![0,1].includes(bonus)||!["symmetric","asymmetric"].includes(mode)||!["sumRank","sumWin","roleRank","roleWin"].includes(objective)||!["fixed","pursue","wait"].includes(selection))throw Error("invalid config");
 const act=teams.map(profiles),kern=teams.map(i=>act[i].map(a=>kernel(i,a,mode))),memo=new Map(),key=s=>JSON.stringify([s.t,s.i,s.n,s.R,s.H]);
 const constant=objective.endsWith("Rank")?18n:12n;
 const num=(v,t)=>Number(v)/Number(12n*pow[d(t)]);
 const totals={states:0,zeroPure:0,multiplePure:0,strictDelay:0,strictWait:0,selectedFallback:0,maxRegret:0,examples:{}};
 function edges(s,m){
  const {t,i,n,R,H}=s,N=sum(n),a=act[i][m],h=teams.filter(j=>j!==i),needed=policy==="baseline"?3:(N+1)%3===0?9:3,out=[];
  for(const {L,c,w} of kern[i][m]){
   const t2=t-L-1,n2=[...n],R2=[...R],H2=[...H];n2[i]++;R2[i]+=L+(c===null&&a[i]===1?bonus:0);if(c!==null)H2[c]+=3;
   if(t2<needed){if(policy!=="baseline"&&n2.some(x=>x!==(N+1)/3))throw Error("incomplete cycle");out.push({w:2*w,L,c,t2,terminal:terminal(n2,R2,H2,objective)});continue;}
   const threshold=policy==="baseline"?0:Math.floor((N+1)/3),un=h.filter(j=>n2[j]===threshold),cand=un.length?un:h,choices=cand.includes(c)?[c]:cand;
   for(const j of choices)out.push({w:2*w/choices.length,L,c,t2,state:{t:t2,i:j,n:n2,R:R2,H:H2}});
  }
  if(sum(out.map(o=>o.w))!==1024)throw Error("transition mass");return out;
 }
 function solve(s){
  const k=key(s),old=memo.get(k);if(old)return old;
  const {t,i,n}=s,N=sum(n),h=teams.filter(j=>j!==i),scale=pow[d(t)],a=act[i];
  if(t<3||policy!=="baseline"&&t<(3-N%3)*3)throw Error("reservation");
  const payoffs=a.map((_,m)=>{
   const u=[0n,0n,0n];
   for(const o of edges(s,m)){
    const child=o.state?solve(o.state).u:o.terminal,exponent=d(t)-1-(o.state?d(o.t2):0),factor=BigInt(o.w)*pow[exponent];
    if(exponent<0)throw Error("time scaling");
    for(const j of teams)u[j]+=factor*child[j];
   }
   if(u.reduce((x,y)=>x+y,0n)!==constant*scale)throw Error("utility mass");
   return u;
  });
  const z=pure(payoffs,a),fixed=a.findIndex(x=>x[i]===0&&h.every(j=>x[j]===2));
  const maxR=m=>z.regrets[m].reduce((v,x)=>x>v?x:v,0n);
  let chosen=fixed;
  if(selection!=="fixed"){
   const minRegret=z.regrets.reduce((best,_,k)=>maxR(k)<best?maxR(k):best,maxR(0));
   const options=z.eq.length?z.eq:a.map((_,m)=>m).filter(m=>maxR(m)===minRegret);
   // Prefer higher or lower pursuit intensity; ties lexicographic by enumeration.
   chosen=options.reduce((best,m)=>{const x=sum(h.map(j=>a[m][j])),y=sum(h.map(j=>a[best][j]));return selection==="pursue"?x>y?m:best:x<y?m:best;},options[0]);
  }
  const delay=h.some(j=>a[chosen][j]===1&&payoffs[chosen][j]>payoffs[a.findIndex(x=>x.every((v,k)=>v===(k===j?2:a[chosen][k])))][j]);
  const wait=h.some(j=>a[chosen][j]===0&&payoffs[chosen][j]>payoffs[a.findIndex(x=>x.every((v,k)=>v===(k===j?2:a[chosen][k])))][j]);
  const v={u:payoffs[chosen],chosen,eq:z.eq,delay,wait,regret:num(maxR(chosen),t),fallback:selection!=="fixed"&&!z.eq.length};
  for(const [label,action] of [["strictDelay",1],["strictWait",0]])if(v[label==="strictDelay"?"delay":"wait"]&&!totals.examples[label]){
   const j=h.find(j=>a[chosen][j]===action&&payoffs[chosen][j]>payoffs[a.findIndex(x=>x.every((x,k)=>x===(k===j?2:a[chosen][k])))][j]);
   const alt=a.findIndex(x=>x.every((x,k)=>x===(k===j?2:a[chosen][k])));
   totals.examples[label]={state:s,team:j,chosen:a[chosen],alternative:a[alt],gain:num(payoffs[chosen][j]-payoffs[alt][j],t),equilibria:z.eq.map(k=>a[k])};
  }
  memo.set(k,v);totals.states++;totals.zeroPure+=Number(!z.eq.length);totals.multiplePure+=Number(z.eq.length>1);totals.strictDelay+=Number(delay);totals.strictWait+=Number(wait);totals.selectedFallback+=Number(v.fallback);totals.maxRegret=Math.max(totals.maxRegret,v.regret);
  return v;
 }
 const roots=teams.map(i=>({t:B-1,i,n:[0,0,0],R:[0,0,0],H:[0,0,0]})),u=[0,0,0];
 for(const s of roots){const v=solve(s);for(const j of teams)u[j]+=num(v.u[j],s.t)/3;}
 // Forward policy mass; count state-dependent occurrences separately from support-set counts.
 const buckets=Array.from({length:B},()=>new Map());
 const add=(s,p,seen)=>{const k=key(s)+":"+seen,old=buckets[s.t].get(k);if(old)old.p+=p;else buckets[s.t].set(k,{s,p,seen});};
 for(const s of roots)add(s,1/3,0);
 const forward={mass:0,innings:0,unused:0,active:0,captures:0,extra:0,unequal:0,strictDelayVisits:0,strictWaitVisits:0,strictDelayProbability:0,strictWaitProbability:0,fallbackProbability:0,utility:[0,0,0]};
 for(let t=B-1;t>=3;t--)for(const {s,p,seen} of buckets[t].values()){
  const v=memo.get(key(s));if(!v)throw Error("missing state");const mask=seen|Number(v.delay)|2*Number(v.wait)|4*Number(v.fallback);
  forward.innings+=p;forward.strictDelayVisits+=p*Number(v.delay);forward.strictWaitVisits+=p*Number(v.wait);
  for(const o of edges(s,v.chosen)){const w=p*o.w/1024;forward.active+=w*o.L;forward.captures+=w*Number(o.c!==null);if(o.state){add(o.state,w,mask);continue;}
   forward.mass+=w;forward.unused+=w*o.t2;const N=sum(s.n)+1;forward.extra+=w*Number(N>3);const n=s.n.map((x,j)=>x+Number(j===s.i));forward.unequal+=w*Number(n.some(x=>x!==n[0]));forward.strictDelayProbability+=w*Number(Boolean(mask&1));forward.strictWaitProbability+=w*Number(Boolean(mask&2));forward.fallbackProbability+=w*Number(Boolean(mask&4));for(const j of teams)forward.utility[j]+=w*Number(o.terminal[j])/12;
  }
 }
 const close=(a,b)=>{if(!Number.isFinite(a)||Math.abs(a-b)>1e-9)throw Error("forward mismatch "+a+" "+b);};
 close(forward.mass,1);close(forward.active+forward.innings+forward.unused+1,B);for(const j of teams)close(forward.utility[j],u[j]);
 return {B,policy,bonus,mode,objective,selection,...totals,certifiedPure:selection!=="fixed"&&totals.zeroPure===0,utility:u,forward};
}

export function runGrid(){
 return [10,12,16].flatMap(B=>["baseline","cycle-captor"].flatMap(policy=>[[1,"symmetric"],[0,"symmetric"],[1,"asymmetric"]].flatMap(([bonus,mode])=>["sumRank","roleRank","sumWin","roleWin"].flatMap(objective=>["fixed","pursue","wait"].map(selection=>evaluate({B,policy,bonus,mode,objective,selection}))))));
}
