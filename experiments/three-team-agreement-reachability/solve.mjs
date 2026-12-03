// Research-only fixed sharing, integer score units of 1/20, exact transition weights.
export const teams=[0,1,2];
export const limits=Object.freeze({states:100000,edges:5000000,rssMiB:1024,ms:600000});
export const sum=a=>a.reduce((x,y)=>x+y,0);
export const key=s=>JSON.stringify([s.t,s.i,s.n,s.R,s.H,s.cap,s.P]);
export function validate(c){
 if(![13,16,19].includes(c.B)||!["M0","M1","M2"].includes(c.model)||![0,2,3,5].includes(c.share)||![0,1,2].includes(c.bonus)||!["low","symmetric","asymmetric","high"].includes(c.mode)||!["attributed","equal"].includes(c.simultaneous)||c.share===0&&c.simultaneous==="equal")throw Error("invalid configuration");
}
export function actions(i,cap){
 const h=teams.filter(j=>j!==i),out=[];
 for(let m=0;m<2;m++)for(let a=0;a<=cap;a++)for(let b=0;b<=cap;b++){const x=[0,0,0];x[i]=m;x[h[0]]=a;x[h[1]]=b;out.push(x);}
 // Short action indices follow #98 bit enumeration, not the usual nested ordering.
 return cap===1?Array.from({length:8},(_,m)=>teams.map(j=>(m>>j)&1)):out;
}
export function kernel(i,a,mode,cap){
 const [j,k]=teams.filter(x=>x!==i),m=a[i],v={low:[1,2,1,2],symmetric:[2,4,2,4],asymmetric:[2,4,4,6],high:[4,6,4,6]}[mode],out=[];
 if(!v||![1,2].includes(cap)||!actions(i,cap).some(x=>x.every((y,l)=>y===a[l])))throw Error("invalid kernel input");
 let reach=1;
 for(let L=1;L<=cap;L++){
  const threshold=cap===1?1:L===1?2:1,p=a[j]>=threshold?v[m]:0,q=a[k]>=threshold?v[2+m]:0,f=64**(cap-L)*reach*(cap===1?64:1);
  out.push({L,c:j,hit:[j],w:2*f*p*(8-q)},{L,c:k,hit:[k],w:2*f*(8-p)*q},{L,c:j,hit:[j,k],w:f*p*q},{L,c:k,hit:[j,k],w:f*p*q});
  reach*=(8-p)*(8-q);
 }
 out.push({L:cap,c:null,hit:[],w:2*reach*(cap===1?64:1)});
 if(sum(out.map(x=>x.w))!==8192)throw Error("kernel mass");
 return out.filter(x=>x.w>0);
}
export function split(Q,share,runner,c,hit,simultaneous){
 const H=[0,0,0],h=teams.filter(j=>j!==runner);
 if(!teams.includes(runner)||!Number.isSafeInteger(Q)||Q<0||![0,2,3,5].includes(share)||!["attributed","equal"].includes(simultaneous)||share===0&&simultaneous==="equal")throw Error("invalid split");
 if(c===null){if(hit.length)throw Error("missing attribution");return H;}
 if(!h.includes(c)||!hit.includes(c)||hit.length<1||hit.length>2||new Set(hit).size!==hit.length||hit.some(j=>!h.includes(j)))throw Error("invalid capture attribution");
 if(hit.length===2&&simultaneous==="equal"){for(const j of hit)H[j]=Q/2;}
 else {H[c]=Q*(10-share)/10;H[h.find(j=>j!==c)]=Q*share/10;}
 if(sum(H)!==Q||H.some(v=>!Number.isSafeInteger(v)||v<0))throw Error("score conservation");
 return H;
}
export function roots(c){validate(c);return teams.map(i=>({t:c.B-1,i,n:[0,0,0],R:[0,0,0],H:[0,0,0],cap:2,P:[0,0,0]}));}
export function edges(c,s,a,events=kernel(s.i,a,c.mode,s.cap)){
 const {t,i,n,R,H,cap,P}=s,N=sum(n),h=teams.filter(j=>j!==i),out=[];
 if(t<(c.model==="M0"?3:(3-N%3)*(cap+1)))throw Error("reservation");
 for(const {L,c:captor,hit,w} of events){
  const t2=t-L-1,n2=[...n],R2=[...R],H2=[...H],P2=[...P],Q=30*cap;
  n2[i]++;P2[i]+=cap;R2[i]+=20*L+(captor===null&&a[i]===1?10*cap*c.bonus:0);
  const gain=split(Q,c.share,i,captor,hit,c.simultaneous);for(const j of h)H2[j]+=gain[j];
  let cap2=cap;
  if(c.model==="M0")cap2=t2>=3?2:0;
  else if((N+1)%3===0)cap2=t2>=9?2:c.model==="M2"&&t2>=6?1:0;
  if(t2<0||t2>=t)throw Error("time conservation");
  const next={t:t2,n:n2,R:R2,H:H2,P:P2,cap:cap2};
  if(!cap2){if(n2.some(x=>x<1)||c.model!=="M0"&&(n2.some(x=>x!==n2[0])||P2.some(x=>x!==P2[0])))throw Error("terminal opportunities");out.push({w:2*w,L,c:captor,hit,gain,terminal:next});continue;}
  const threshold=c.model==="M0"?0:Math.floor((N+1)/3),un=h.filter(j=>n2[j]===threshold),cand=un.length?un:h,choices=c.model==="M0"&&cand.includes(captor)?[captor]:cand;
  for(const j of choices)out.push({w:2*w/choices.length,L,c:captor,hit,gain,state:{...next,i:j}});
 }
 if(sum(out.map(x=>x.w))!==16384)throw Error("transition mass");
 return out;
}
export function enumerate(c,{budget=limits,clock=()=>Date.now(),rss=()=>null,onProgress=()=>{}}={}){
 validate(c);
 for(const k of Object.keys(limits))if(!Number.isFinite(budget[k])||budget[k]<=0)throw Error("invalid budget "+k);
 const start=clock(),seen=new Set(),queue=[],terminals=new Set(),depthCounts={},totals={states:0,expanded:0,edges:0,terminalEdges:0,terminalStates:0,profiles:0,maxDepth:0,maxRssMiB:null};
 const report=()=>({...totals,elapsedMs:Math.max(0,clock()-start)});
 const stop=reason=>{const e=Error(reason);e.limit=true;throw e;};
 function guard(){
  const m=rss();if(m!==null){if(!Number.isFinite(m)||m<0)throw Error("invalid RSS");totals.maxRssMiB=Math.max(totals.maxRssMiB??0,m);if(m>=budget.rssMiB)stop("rss");}
  if(clock()-start>=budget.ms)stop("time");
 }
 function add(s){const k=key(s);if(seen.has(k))return;if(seen.size+terminals.size>=budget.states)stop("states");seen.add(k);queue.push(s);totals.states=seen.size;}
 const cached=Object.fromEntries([1,2].map(cap=>[cap,teams.map(i=>actions(i,cap).map(a=>({a,events:kernel(i,a,c.mode,cap)})))]));
 try{
  guard();for(const s of roots(c))add(s);
  for(let cursor=0;cursor<queue.length;cursor++){
   guard();const s=queue[cursor],d=sum(s.n);depthCounts[d]=(depthCounts[d]??0)+1;totals.maxDepth=Math.max(totals.maxDepth,d);
   for(const {a,events} of cached[s.cap][s.i]){
    totals.profiles++;
    for(const o of edges(c,s,a,events)){
     if(totals.edges>=budget.edges)stop("edges");totals.edges++;
     if(o.state)add(o.state);else{totals.terminalEdges++;const q=o.terminal;const k=JSON.stringify([q.t,q.n,q.R,q.H,q.P]);if(!terminals.has(k)){if(seen.size+terminals.size>=budget.states)stop("states");terminals.add(k);}totals.terminalStates=terminals.size;totals.maxDepth=Math.max(totals.maxDepth,sum(q.n));}
    }
   }
   totals.expanded++;if(totals.expanded%256===0)onProgress(report());
  }
  guard();return {...c,status:"complete",...report(),depthCounts};
 }catch(e){if(!e.limit)throw e;return {...c,status:"unresolved",reason:e.message,countsAreLowerBounds:true,...report(),depthCounts};}
}
export function configs(Bs=[13,16]){return Bs.flatMap(B=>["M0","M1","M2"].flatMap(model=>[0,2,3,5].map(share=>({B,model,share,bonus:1,mode:"asymmetric",simultaneous:"attributed"}))));}
export function deterministic(row){const {elapsedMs,maxRssMiB,...x}=row;return x;}
