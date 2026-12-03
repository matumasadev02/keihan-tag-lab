import {finalStates,stagePayoffs,solvePure} from "../three-team-stage-equilibria/solve.mjs";

export function analyze(payoffs,win,rank,runner){
 const {equilibria}=solvePure(payoffs),teams=[0,1,2],hunters=teams.filter(i=>i!==runner);
 const metrics={equilibria:equilibria.length,weakPair:0,strictPair:0,hunterWeakPair:0,hunterStrictPair:0,neutralKingmaking:0,rankNeutralKingmaking:0,rankGainKingmaking:0,strictWait:0,neutralWait:0,bothWait:0,maxPairGain:0,maxKingShift:0,maxRankNeutralShift:0,maxRankGainShift:0,spread:0,winSpread:0};
 const evidence={};
 const record=(k,m,alt,actors,delta)=>{if(!evidence[k])evidence[k]={m,alt,actors,delta};};
 const impossible=teams.filter(i=>win.every(u=>u[i]===0));
 if(equilibria.length)for(const i of teams){metrics.spread=Math.max(metrics.spread,Math.max(...equilibria.map(m=>payoffs[m][i]))-Math.min(...equilibria.map(m=>payoffs[m][i])));metrics.winSpread=Math.max(metrics.winSpread,Math.max(...equilibria.map(m=>win[m][i]))-Math.min(...equilibria.map(m=>win[m][i])));}
 for(const m of equilibria){
  const flags={weakPair:false,strictPair:false,hunterWeakPair:false,hunterStrictPair:false,neutralKingmaking:false,rankNeutralKingmaking:false,rankGainKingmaking:false,strictWait:false,neutralWait:false};
  for(let a=0;a<3;a++)for(let b=a+1;b<3;b++){
   const alt=m^(1<<a)^(1<<b),d=payoffs[alt].map((u,i)=>u-payoffs[m][i]),weak=d[a]>=0&&d[b]>=0&&(d[a]>0||d[b]>0),strict=d[a]>0&&d[b]>0;
   if(weak){flags.weakPair=true;metrics.maxPairGain=Math.max(metrics.maxPairGain,d[a]+d[b]);record("weakPair",m,alt,[a,b],d);if(a!==runner&&b!==runner){flags.hunterWeakPair=true;record("hunterWeakPair",m,alt,[a,b],d);}}
   if(strict){flags.strictPair=true;record("strictPair",m,alt,[a,b],d);if(a!==runner&&b!==runner){flags.hunterStrictPair=true;record("hunterStrictPair",m,alt,[a,b],d);}}
  }
  for(const i of impossible){
   const alt=m^(1<<i),dw=win[alt].map((u,j)=>u-win[m][j]),dr=rank[alt].map((u,j)=>u-rank[m][j]),du=payoffs[alt][i]-payoffs[m][i],shift=Math.max(...dw.map(Math.abs));
   if(shift>0&&du===0){flags.neutralKingmaking=true;metrics.maxKingShift=Math.max(metrics.maxKingShift,shift);record("neutralKingmaking",m,alt,[i],dw);}
   // These two categories are conditioned on win-objective NE, not a claim of rank-objective equilibrium.
   if(shift>0&&dr[i]===0){flags.rankNeutralKingmaking=true;metrics.maxRankNeutralShift=Math.max(metrics.maxRankNeutralShift,shift);record("rankNeutralKingmaking",m,alt,[i],dw);}
   if(shift>0&&dr[i]>0){flags.rankGainKingmaking=true;metrics.maxRankGainShift=Math.max(metrics.maxRankGainShift,shift);record("rankGainKingmaking",m,alt,[i],dw);}
  }
  for(const i of hunters)if(!(m&(1<<i))){
   const alt=m^(1<<i),loss=payoffs[m][i]-payoffs[alt][i];if(loss<0)throw Error("not equilibrium");const k=loss>0?"strictWait":"neutralWait";flags[k]=true;record(k,m,alt,[i],payoffs[alt].map((u,j)=>u-payoffs[m][j]));
  }
  if(hunters.every(i=>!(m&(1<<i)))){metrics.bothWait++;record("bothWait",m,m,hunters,[0,0,0]);}
  for(const k of Object.keys(flags))metrics[k]+=Number(flags[k]);
 }
 return {metrics,evidence,impossible,equilibria};
}

export function runVulnerabilityGrid(){
 const rows=[],keys=["sumRank","sumWin","roleRank","roleWin"];
 const countKeys=["weakPair","strictPair","hunterWeakPair","hunterStrictPair","neutralKingmaking","rankNeutralKingmaking","rankGainKingmaking","strictWait","neutralWait","bothWait"];
 const maxKeys=["maxPairGain","maxKingShift","maxRankNeutralShift","maxRankGainShift","spread","winSpread"];
 for(const B of [10,12,14,16,19])for(const policy of ["baseline","cycle-captor"]){
  const states=finalStates(B,policy);
  for(const bonus of [0,1,2])for(const mode of ["symmetric","asymmetric"]){
   const metrics=Object.fromEntries(keys.map(k=>[k,{equilibria:0,noPure:0,impossibleStates:0,impossibleTeamStates:0,any:Object.fromEntries(countKeys.map(k=>[k,0])),all:Object.fromEntries(countKeys.map(k=>[k,0])),profiles:Object.fromEntries(countKeys.map(k=>[k,0])),max:Object.fromEntries(maxKeys.map(k=>[k,0])),examples:{}}]));
   for(const state of states){
    const games=stagePayoffs(state,{bonus,mode});
    for(const k of keys){
     const prefix=k.startsWith("sum")?"sum":"role",z=analyze(games[k],games[prefix+"Win"],games[prefix+"Rank"],state.i),m=metrics[k],v=z.metrics;
     m.equilibria+=v.equilibria;m.noPure+=Number(!v.equilibria);m.impossibleStates+=Number(z.impossible.length>0);m.impossibleTeamStates+=z.impossible.length;
     for(const n of countKeys){m.any[n]+=Number(v[n]>0);m.all[n]+=Number(v.equilibria>0&&v[n]===v.equilibria);m.profiles[n]+=v[n];if(v[n]&&!m.examples[n])m.examples[n]={state,impossible:z.impossible,equilibria:z.equilibria,payoffs:games[k],win:games[prefix+"Win"],rank:games[prefix+"Rank"],...z.evidence[n]};}
     for(const n of maxKeys)m.max[n]=Math.max(m.max[n],v[n]);
    }
   }
   for(const m of Object.values(metrics))for(const n of countKeys)if(m.all[n]>m.any[n]||m.any[n]>states.length||m.profiles[n]>m.equilibria)throw Error("count invariant");
   rows.push({B,policy,bonus,mode,states:states.length,metrics});
  }
 }
 return rows;
}
