// Research reference only: fixed hazards, no strategic action selection.
const teams=[0,1,2],T=2,h=1,b=1,Q=3,eps=1e-10;
const sum=a=>a.reduce((s,x)=>s+x,0),zeros=()=>[0,0,0];
function close(a,b,label){if(!Number.isFinite(a)||Math.abs(a-b)>eps)throw Error(label+": "+a+" vs "+b);}
export function outcomes(hazards,runner){
 if(!Array.isArray(hazards)||hazards.length!==3||hazards.some(p=>!Number.isFinite(p)||p<0||p>1)||!teams.includes(runner))throw Error("invalid hazards/runner");
 const [j,k]=teams.filter(i=>i!==runner),p=hazards[j],q=hazards[k],miss=(1-p)*(1-q),out=[];
 for(let L=1;L<=T;L++){const reach=miss**(L-1);
  for(const [captor,simultaneous,prob] of [[j,false,p*(1-q)],[k,false,(1-p)*q],[j,true,p*q/2],[k,true,p*q/2]])if(reach*prob>0)out.push({L,captor,simultaneous,prob:reach*prob});
 }
 if(miss**T>0)out.push({L:T,captor:null,simultaneous:false,prob:miss**T});
 close(sum(out.map(x=>x.prob)),1,"inning mass");return out;
}
export function nextRunners(runner,counts,captor){
 if(!teams.includes(runner)||!Array.isArray(counts)||counts.length!==3||counts.some(x=>!Number.isSafeInteger(x)||x<0)||counts[runner]<1||(captor!==null&&(!teams.includes(captor)||captor===runner)))throw Error("invalid transition");
 const hunters=teams.filter(i=>i!==runner),unplayed=hunters.filter(i=>counts[i]===0),candidates=unplayed.length?unplayed:hunters;
 return {candidates,choices:candidates.includes(captor)?[captor]:candidates};
}
export function rank(scores){
 if(!Array.isArray(scores)||scores.length!==3||scores.some(x=>!Number.isSafeInteger(x)))throw Error("invalid scores");
 return teams.map(i=>{const higher=scores.filter(s=>s>scores[i]).length,tied=scores.filter(s=>s===scores[i]).length;return {utility:1-(higher+(tied-1)/2)/2,win:higher===0?1/tied:0,rank:1+higher+(tied-1)/2};});
}
export function evaluate({B,hazards,initial="uniform"}){
 if(![10,12,14].includes(B)||(!teams.includes(initial)&&initial!=="uniform"))throw Error("invalid configuration");
 const kernels=teams.map(i=>outcomes(hazards,i));
 const buckets=Array.from({length:B+1},()=>new Map());
 function add(R,runner,n,r,g,p){
  if(p===0)return;const key=JSON.stringify([runner,n,r,g]),old=buckets[R].get(key);
  if(old)old.p+=p;else buckets[R].set(key,{runner,n,r,g,p});
 }
 for(const i of initial==="uniform"?teams:[initial])add(B-b,i,zeros(),zeros(),zeros(),initial==="uniform"?1/3:1);
 const m={terminalMass:0,innings:0,active:0,unused:0,captures:0,simultaneous:0,extraProbability:0,unequalRunnerProbability:0,priorityApplied:0,priorityBlocked:0,transitions:0,runnerCounts:zeros(),hunterCounts:zeros(),runnerPoints:zeros(),hunterPoints:zeros(),utility:zeros(),winShare:zeros(),expectedRank:zeros(),captureByTeam:zeros(),finishCounts:{},states:0};
 for(let R=B-b;R>=0;R--)for(const s of buckets[R].values()){
  m.states++;const {runner,n,r,g,p}=s;
  if(R<T+h){
   if(n.some(x=>x===0))throw Error("missing first runner");
   const rounds=sum(n),scores=r.map((x,i)=>x+g[i]),ranks=rank(scores);
   m.terminalMass+=p;m.innings+=p*rounds;m.unused+=p*R;m.extraProbability+=p*(rounds>3?1:0);m.unequalRunnerProbability+=p*(Math.max(...n)>Math.min(...n)?1:0);m.finishCounts[rounds]=(m.finishCounts[rounds]??0)+p;
   for(const i of teams){m.runnerCounts[i]+=p*n[i];m.hunterCounts[i]+=p*(rounds-n[i]);m.runnerPoints[i]+=p*r[i];m.hunterPoints[i]+=p*g[i];m.utility[i]+=p*ranks[i].utility;m.winShare[i]+=p*ranks[i].win;m.expectedRank[i]+=p*ranks[i].rank;}
   continue;
  }
  for(const o of kernels[runner]){
   const mass=p*o.prob,R2=R-o.L-h,n2=[...n],r2=[...r],g2=[...g];n2[runner]++;r2[runner]+=o.L;m.active+=mass*o.L;
   if(o.captor!==null){g2[o.captor]+=Q;m.captures+=mass;m.captureByTeam[o.captor]+=mass;if(o.simultaneous)m.simultaneous+=mass;}
   if(R2<T+h){add(R2,runner,n2,r2,g2,mass);continue;}
   const {candidates,choices}=nextRunners(runner,n2,o.captor);
   m.transitions+=mass;if(o.captor!==null){if(candidates.includes(o.captor))m.priorityApplied+=mass;else m.priorityBlocked+=mass;}
   for(const i of choices)add(R2,i,n2,r2,g2,mass/choices.length);
  }
 }
 close(m.terminalMass,1,"terminal mass");close(sum(m.finishCounts?Object.values(m.finishCounts):[]),1,"finish mass");
 close(sum(m.utility),1.5,"utility sum");close(sum(m.winShare),1,"win share sum");close(sum(m.expectedRank),6,"rank sum");close(sum(m.runnerCounts),m.innings,"runner counts");close(sum(m.hunterCounts),2*m.innings,"hunter counts");close(sum(m.runnerPoints),m.active,"runner points");close(sum(m.captureByTeam),m.captures,"capture attribution");close(sum(m.hunterPoints),Q*m.captures,"capture fund");close(m.active+h*m.innings+m.unused+b,B,"time accounting");close(m.transitions,m.innings-1,"transition count");
 return {B,hazards:[...hazards],initial,T,h,b,Q,...m};
}
export function grid(){return [10,12,14].flatMap(B=>[[0,0,0],[.25,.25,.25],[.5,.5,.5],[1,1,1],[.25,.5,.75]].flatMap(hazards=>["uniform",0,1,2].map(initial=>({B,hazards,initial}))));}
export function runGrid(){return grid().map(evaluate);}
