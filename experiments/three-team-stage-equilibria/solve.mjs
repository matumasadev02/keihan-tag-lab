export function solvePure(payoffs){
 if(!Array.isArray(payoffs)||payoffs.length!==8||Array.from(payoffs,x=>Array.isArray(x)&&x.length===3&&[0,1,2].every(i=>Number.isSafeInteger(x[i])&&Math.abs(x[i])<=1e9)).some(x=>!x))throw Error("expected 8 three-player integer payoff vectors");
 const regrets=payoffs.map((u,m)=>u.map((v,i)=>Math.max(0,payoffs[m^(1<<i)][i]-v)));
 return {regrets,equilibria:regrets.flatMap((v,m)=>v.every(x=>x===0)?[m]:[]),minMaxRegret:Math.min(...regrets.map(v=>Math.max(...v)))};
}

export function finalStates(B,policy){
 if(![10,12,14,16,19].includes(B)||!["baseline","cycle-captor"].includes(policy))throw Error("invalid prefix configuration");
 const teams=[0,1,2],buckets=Array.from({length:B},()=>new Map()),out=[];
 const add=(t,i,n,R,H)=>{const s={t,i,n,R,H};buckets[t].set(JSON.stringify(s),s);};
 for(const i of teams)add(B-1,i,[0,0,0],[0,0,0],[0,0,0]);
 for(let t=B-1;t>=3;t--)for(const s of buckets[t].values()){
  const {i,n,R,H}=s,N=n.reduce((a,b)=>a+b,0),hunters=teams.filter(j=>j!==i);
  const needed=policy==="baseline"?3:(N+1)%3===0?9:3;
  // Every possible final outcome must stop, including a first-tick capture.
  if(t-2<needed){out.push(s);continue;}
  for(const [L,c] of [[1,hunters[0]],[1,hunters[1]],[2,hunters[0]],[2,hunters[1]],[2,null]]){
   const t2=t-L-1;if(t2<needed)continue;
   const n2=[...n],R2=[...R],H2=[...H];n2[i]++;R2[i]+=L;if(c!==null)H2[c]+=3;
   const threshold=policy==="baseline"?0:Math.floor((N+1)/3),unplayed=hunters.filter(j=>n2[j]===threshold),cand=unplayed.length?unplayed:hunters;
   for(const j of cand.includes(c)?[c]:cand)add(t2,j,n2,R2,H2);
  }
 }
 return out;
}

export function stagePayoffs(s,{bonus,mode}){
 const teams=[0,1,2],{i,n,R,H}=s;
 if(!teams.includes(i)||![0,1,2].includes(bonus)||!["symmetric","asymmetric"].includes(mode)||![n,R,H].every(a=>Array.isArray(a)&&a.length===3&&teams.every(j=>Number.isSafeInteger(a[j])&&a[j]>=0)))throw Error("invalid stage");
 const N=n.reduce((a,b)=>a+b,0)+1,nR=n.map((v,j)=>v+Number(j===i)),nH=nR.map(v=>N-v);
 if(teams.some(j=>!nR[j]||!nH[j]))throw Error("unplayed role at terminal");
 const [j,k]=teams.filter(x=>x!==i),all={sumRank:[],sumWin:[],roleRank:[],roleWin:[]};
 for(let m=0;m<8;m++){
  const mission=Boolean(m&(1<<i)),p=(m&(1<<j))?(mission?2:1):0,q=(m&(1<<k))?(mission?mode==="asymmetric"?3:2:mode==="asymmetric"?2:1):0;
  // Bernoulli numerators /4; common mass denominator 512, including fair simultaneous attribution.
  const miss=(4-p)*(4-q),out=[];
  for(const L of [1,2]){const factor=L===1?16:miss;out.push([L,j,2*factor*p*(4-q)+factor*p*q],[L,k,2*factor*(4-p)*q+factor*p*q]);}
  out.push([2,null,2*miss*miss]);
  if(out.reduce((a,x)=>a+x[2],0)!==512)throw Error("mass");
  const u=Object.fromEntries(Object.keys(all).map(k=>[k,[0,0,0]]));
  for(const [L,c,w] of out){
   if(!w)continue;const R2=[...R],H2=[...H];R2[i]+=L+(mission&&c===null?bonus:0);if(c!==null)H2[c]+=3;
   const sum=teams.map(x=>[BigInt(R2[x])+BigInt(H2[x]),1n]),role=teams.map(x=>[BigInt(R2[x])*BigInt(nH[x])+BigInt(H2[x])*BigInt(nR[x]),2n*BigInt(nR[x])*BigInt(nH[x])]);
   for(const [scores,key] of [[sum,"sum"],[role,"role"]])for(const x of teams){
    const d=scores.map(([a,b])=>a*scores[x][1]-scores[x][0]*b),high=d.filter(v=>v>0n).length,tie=d.filter(v=>v===0n).length;
    u[key+"Rank"][x]+=w*(12-6*high-3*(tie-1));u[key+"Win"][x]+=w*(high===0?12/tie:0);
   }
  }
  for(const key of Object.keys(all)){if(u[key].reduce((a,b)=>a+b,0)!==512*(key.endsWith("Rank")?18:12))throw Error("constant sum");all[key].push(u[key]);}
 }
 return all;
}

export function runGrid(){
 const rows=[],keys=["sumRank","sumWin","roleRank","roleWin"];
 for(const B of [10,12,14,16,19])for(const policy of ["baseline","cycle-captor"]){
  const states=finalStates(B,policy);
  for(const bonus of [0,1,2])for(const mode of ["symmetric","asymmetric"]){
   const metrics=Object.fromEntries(keys.map(k=>[k,{zero:0,one:0,multiple:0,maxMinRegret:0,examples:{}}])),different={sum:0,role:0,rank:0,win:0};
   for(const s of states){
    const games=stagePayoffs(s,{bonus,mode}),sol=Object.fromEntries(keys.map(k=>[k,solvePure(games[k])]));
    for(const k of keys){const z=sol[k],m=metrics[k],type=z.equilibria.length===0?"zero":z.equilibria.length===1?"one":"multiple";m[type]++;m.maxMinRegret=Math.max(m.maxMinRegret,z.minMaxRegret);if(!m.examples[type])m.examples[type]={state:s,payoffs:games[k],...z};}
    for(const [key,a,b] of [["sum","sumRank","sumWin"],["role","roleRank","roleWin"],["rank","sumRank","roleRank"],["win","sumWin","roleWin"]])different[key]+=Number(sol[a].equilibria.join(",")!==sol[b].equilibria.join(","));
   }
   for(const k of keys)if(metrics[k].zero+metrics[k].one+metrics[k].multiple!==states.length)throw Error("count");
   rows.push({B,policy,bonus,mode,states:states.length,metrics,different});
  }
 }
 return rows;
}
