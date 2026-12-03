import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {finalStates,stagePayoffs} from "../experiments/three-team-stage-equilibria/solve.mjs";
import {analyze,runVulnerabilityGrid} from "../experiments/three-team-stage-vulnerabilities/solve.mjs";
function reference(payoffs,win,rank,runner){
 const fields=["weakPair","strictPair","hunterWeakPair","hunterStrictPair","neutralKingmaking","rankNeutralKingmaking","rankGainKingmaking","strictWait","neutralWait","bothWait"],counts=Object.fromEntries(fields.map(k=>[k,0]));
 const actions=m=>[m%2,Math.floor(m/2)%2,Math.floor(m/4)];
 const eq=[],impossible=[0,1,2].filter(i=>win.every(u=>u[i]===0));
 for(let m=0;m<8;m++){
  const u=payoffs[m],a=actions(m),changed=Array.from({length:8},(_,alt)=>actions(alt).flatMap((v,i)=>v!==a[i]?[i]:[]));
  if(changed.some((ids,alt)=>ids.length===1&&payoffs[alt][ids[0]]>u[ids[0]]))continue;
  eq.push(m);const flags=new Set();
  if(a.every((v,i)=>i===runner||v===0))flags.add("bothWait");
  for(let alt=0;alt<8;alt++){
   const ids=changed[alt];if(ids.length===2){const [i,j]=ids,x=payoffs[alt][i]-u[i],y=payoffs[alt][j]-u[j];if(Math.min(x,y)>=0&&x+y>0){flags.add("weakPair");if(!ids.includes(runner))flags.add("hunterWeakPair");}if(Math.min(x,y)>0){flags.add("strictPair");if(!ids.includes(runner))flags.add("hunterStrictPair");}}
   if(ids.length===1){const [i]=ids;if(i!==runner&&a[i]===0)flags.add(payoffs[alt][i]===u[i]?"neutralWait":"strictWait");
    if(impossible.includes(i)&&win[alt].some((v,j)=>v!==win[m][j])){if(payoffs[alt][i]===u[i])flags.add("neutralKingmaking");if(rank[alt][i]===rank[m][i])flags.add("rankNeutralKingmaking");if(rank[alt][i]>rank[m][i])flags.add("rankGainKingmaking");}
   }
  }
  for(const k of flags)counts[k]++;
 }
 return {counts,eq,impossible};
}
test("independent action-vector scan agrees for 432 games",()=>{
 for(const B of [10,14,19])for(const policy of ["baseline","cycle-captor"]){const st=finalStates(B,policy);for(const s of [st[0],st[Math.floor(st.length/2)],st.at(-1)])for(const bonus of [0,1,2])for(const mode of ["symmetric","asymmetric"]){const g=stagePayoffs(s,{bonus,mode});for(const k of Object.keys(g)){const p=k.startsWith("sum")?"sum":"role",x=analyze(g[k],g[p+"Win"],g[p+"Rank"],s.i),y=reference(g[k],g[p+"Win"],g[p+"Rank"],s.i);assert.deepEqual(x.equilibria,y.eq);assert.deepEqual(x.impossible,y.impossible);for(const n of Object.keys(y.counts))assert.equal(x.metrics[n],y.counts[n],n);}}}
});
test("strict pair witness: Nash does not imply two-player stability",()=>{
 const s={t:4,i:2,n:[2,3,1],R:[2,4,2],H:[6,6,3]},g=stagePayoffs(s,{bonus:1,mode:"symmetric"});
 // Confirm the precise witness by looking across the preregistered bonus/mode grid.
 let found=false;for(const bonus of [0,1,2])for(const mode of ["symmetric","asymmetric"]){const p=stagePayoffs(s,{bonus,mode}),z=analyze(p.roleRank,p.roleWin,p.roleRank,s.i);if(z.evidence.strictPair){const e=z.evidence.strictPair;assert.ok(e.actors.every(i=>e.delta[i]>0));assert.ok(z.equilibria.includes(e.m));found=true;}}
 assert.ok(found);
});
test("all saved rows and previous stage classification reproduce",()=>{
 const read=p=>JSON.parse(readFileSync(new URL(p,import.meta.url),"utf8")).rows,rows=runVulnerabilityGrid(),saved=read("../experiments/three-team-stage-vulnerabilities/results.json"),old=read("../experiments/three-team-stage-equilibria/results.json");assert.equal(rows.length,60);assert.deepEqual(rows,saved);
 for(let i=0;i<rows.length;i++){const a=rows[i],b=old[i];for(const k of ["B","policy","bonus","mode","states"])assert.equal(a[k],b[k]);for(const [key,m] of Object.entries(a.metrics)){assert.equal(m.noPure,b.metrics[key].zero);assert.ok(m.equilibria>=b.metrics[key].one+2*b.metrics[key].multiple);for(const n of Object.keys(m.any)){assert.ok(m.all[n]<=m.any[n]&&m.any[n]<=a.states);assert.ok(m.profiles[n]<=m.equilibria);}}}
});
