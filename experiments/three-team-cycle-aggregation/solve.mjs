export function roleScore(R,H,nR,nH){
 if(![R,H,nR,nH].every(Number.isSafeInteger)||nR<0||nH<0)throw Error("invalid role score");
 if(!nR||!nH)return null;
 return [BigInt(R)*BigInt(nH)+BigInt(H)*BigInt(nR),2n*BigInt(nR)*BigInt(nH)];
}

export function compare(a,b){if(a===null||b===null)throw Error("unranked role");const d=a[0]*b[1]-b[0]*a[1];return d>0n?1:d<0n?-1:0;}

export function evaluate({B,hazards,initial="uniform",policy="baseline"}){
 const teams=[0,1,2],T=2,h=1,b=1,Q=3,eps=1e-10,zero=()=>[0,0,0],sum=a=>a.reduce((s,x)=>s+x,0);
 if(![10,12,14,16,19].includes(B)||(!teams.includes(initial)&&initial!=="uniform")||!["baseline","cycle-captor","cycle-uniform","cycle-fixed"].includes(policy)||!Array.isArray(hazards)||hazards.length!==3||teams.some(i=>!Number.isFinite(hazards[i])||hazards[i]<0||hazards[i]>1))throw Error("invalid config");
 const close=(a,z)=>{if(!Number.isFinite(a)||Math.abs(a-z)>eps)throw Error(`invariant ${a} vs ${z}`);};
 // Independently enumerate each tick's four Bernoulli events.
 const kernel=teams.map(i=>{const [j,k]=teams.filter(t=>t!==i),out=[];let reach=1;for(let L=1;L<=T;L++){for(const J of [0,1])for(const K of [0,1]){const w=reach*(J?hazards[j]:1-hazards[j])*(K?hazards[k]:1-hazards[k]);if(!w)continue;if(J&&K){out.push([L,j,w/2],[L,k,w/2]);}else if(J||K)out.push([L,J?j:k,w]);}reach*=(1-hazards[j])*(1-hazards[k]);}if(reach)out.push([T,null,reach]);close(sum(out.map(x=>x[2])),1);return out;});
 const buckets=Array.from({length:B+1},()=>new Map());
 function add(t,i,n,R,H,p){const key=JSON.stringify([i,n,R,H]),old=buckets[t].get(key);if(old)old.p+=p;else buckets[t].set(key,{i,n,R,H,p});}
 for(const i of initial==="uniform"?teams:[initial])add(B-b,i,zero(),zero(),zero(),initial==="uniform"?1/3:1);
 const m={mass:0,innings:0,active:0,unused:0,captures:0,extraProbability:0,unequalRunnerProbability:0,runnerCounts:zero(),hunterCounts:zero(),runnerPoints:zero(),hunterPoints:zero(),sumUtility:zero(),roleUtility:zero(),sumWin:zero(),roleWin:zero(),rankChangeProbability:0,winnerSetChangeProbability:0,finishCounts:{}};
 function settle(t,n,R,H,p){
  const N=sum(n),hc=n.map(v=>N-v);if(n.some(v=>!v)||hc.some(v=>!v))throw Error("unplayed role in normal terminal");
  const a=teams.map(i=>[BigInt(R[i])+BigInt(H[i]),1n]),z=teams.map(i=>roleScore(R[i],H[i],n[i],hc[i]));
  if(policy!=="baseline"&&n.some(v=>v!==N/3))throw Error("incomplete cycle");
  let changed=false;for(const i of teams)for(const j of teams){if(compare(a[i],a[j])!==compare(z[i],z[j]))changed=true;if(n.every(v=>v===n[0])&&compare(z[i],z[j])!==compare([2n*BigInt(R[i])+BigInt(H[i]),1n],[2n*BigInt(R[j])+BigInt(H[j]),1n]))throw Error("equal cycle identity");}
  const wins=s=>teams.filter(i=>teams.every(j=>compare(s[i],s[j])>=0)).join(",");
  m.rankChangeProbability+=p*Number(changed);m.winnerSetChangeProbability+=p*Number(wins(a)!==wins(z));m.mass+=p;m.innings+=p*N;m.unused+=p*t;m.extraProbability+=p*Number(N>3);m.unequalRunnerProbability+=p*Number(n.some(v=>v!==n[0]));m.finishCounts[N]=(m.finishCounts[N]??0)+p;
  for(const i of teams){m.runnerCounts[i]+=p*n[i];m.hunterCounts[i]+=p*hc[i];m.runnerPoints[i]+=p*R[i];m.hunterPoints[i]+=p*H[i];for(const [s,u,w] of [[a,m.sumUtility,m.sumWin],[z,m.roleUtility,m.roleWin]]){const high=teams.filter(j=>compare(s[j],s[i])>0).length,tie=teams.filter(j=>compare(s[j],s[i])===0).length;u[i]+=p*(1-(high+(tie-1)/2)/2);w[i]+=p*(high===0?1/tie:0);}}
 }
 for(let t=B-b;t>=0;t--)for(const {i,n,R,H,p} of buckets[t].values()){
  const N=sum(n);
  if(policy!=="baseline"){const remaining=3-N%3;if(t<remaining*(T+h))throw Error("reservation invariant");}
  if(t<T+h)throw Error("unreserved inning");
  for(const [L,captor,prob] of kernel[i]){
   const w=p*prob,t2=t-L-h,n2=[...n],R2=[...R],H2=[...H];n2[i]++;R2[i]+=L;m.active+=w*L;if(captor!==null){H2[captor]+=Q;m.captures+=w;}
   const complete=(N+1)%3===0,needed=policy==="baseline"?T+h:complete?3*(T+h):T+h;
   if(t2<needed){settle(t2,n2,R2,H2,w);continue;}
   const hunters=teams.filter(j=>j!==i),threshold=policy==="baseline"?0:Math.floor((N+1)/3),unplayed=hunters.filter(j=>n2[j]===threshold),candidates=unplayed.length?unplayed:hunters;
   let choices=candidates.includes(captor)?[captor]:candidates;
   if(policy!=="baseline"&&complete){if(policy==="cycle-uniform")choices=hunters;if(policy==="cycle-fixed")choices=[(i+1)%3];}
   for(const j of choices)add(t2,j,n2,R2,H2,w/choices.length);
  }
 }
 close(m.mass,1);close(sum(m.runnerCounts),m.innings);close(sum(m.hunterCounts),2*m.innings);close(sum(m.runnerPoints),m.active);close(sum(m.hunterPoints),Q*m.captures);close(m.active+h*m.innings+m.unused+b,B);close(sum(Object.values(m.finishCounts)),1);
 for(const [u,w] of [[m.sumUtility,m.sumWin],[m.roleUtility,m.roleWin]]){close(sum(u),1.5);close(sum(w),1);}
 return {B,hazards:[...hazards],initial,policy,...m};
}

export function runGrid(){return [10,12,14,16,19].flatMap(B=>[[0,0,0],[.25,.25,.25],[.5,.5,.5],[1,1,1],[.25,.5,.75]].flatMap(hazards=>["uniform",0,1,2].flatMap(initial=>["baseline","cycle-captor","cycle-uniform","cycle-fixed"].map(policy=>evaluate({B,hazards,initial,policy})))));}
