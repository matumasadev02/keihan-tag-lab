import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {solvePure,finalStates,stagePayoffs,runGrid} from "../experiments/three-team-stage-equilibria/solve.mjs";
function reference(s,bonus,mode,m){
 const {i,n,R,H}=s,teams=[0,1,2],hunters=teams.filter(j=>j!==i),mission=Boolean(m&(1<<i));
 const p=hunters.map((j,k)=>m&(1<<j)?(mission?2:1)+(mode==="asymmetric"&&k===1?1:0):0),out={sumRank:[0,0,0],sumWin:[0,0,0],roleRank:[0,0,0],roleWin:[0,0,0]};
 for(let a=0;a<4;a++)for(let b=0;b<4;b++)for(let c=0;c<4;c++)for(let d=0;d<4;d++)for(let coin=0;coin<2;coin++){
  let cap=null,L=2;for(const [t,x,y] of [[1,a,b],[2,c,d]]){const hits=hunters.filter((_,k)=>(k?y:x)<p[k]);if(hits.length){cap=hits.length===2?hits[coin]:hits[0];L=t;break;}}
  const r=[...R],h=[...H],nr=n.map((v,j)=>v+Number(j===i)),N=nr.reduce((v,x)=>v+x,0);r[i]+=L+(mission&&cap===null?bonus:0);if(cap!==null)h[cap]+=3;
  for(const [key,scores] of [["sum",teams.map(j=>r[j]+h[j])],["role",teams.map(j=>(r[j]*(N-nr[j])+h[j]*nr[j])/(2*nr[j]*(N-nr[j])))]]){
   for(const j of teams){const high=scores.filter(v=>v>scores[j]+1e-12).length,tie=scores.filter(v=>Math.abs(v-scores[j])<=1e-12).length;out[key+"Rank"][j]+=12-6*high-3*(tie-1);out[key+"Win"][j]+=high?0:12/tie;}
  }
 }
 return out;
}
test("pure equilibrium absence, multiplicity, ties and input validation",()=>{
 const pennies=Array.from({length:8},(_,m)=>{const same=(m&1)===((m>>1)&1);return [Number(same),Number(!same),0];});
 assert.deepEqual(solvePure(pennies).equilibria,[]);assert.equal(solvePure(pennies).minMaxRegret,1);
 const coord=Array.from({length:8},(_,m)=>Array(3).fill(Number(m===0||m===7)));
 assert.deepEqual(solvePure(coord).equilibria,[0,7]);
 assert.equal(solvePure(Array.from({length:8},()=>[0,0,0])).equilibria.length,8);
 assert.throws(()=>solvePure(Array(8)));assert.throws(()=>solvePure(Array.from({length:8},()=>[0,0,NaN])));
});
test("final-only reachable states and normal terminal role counts",()=>{
 for(const B of [10,12,14,16,19])for(const policy of ["baseline","cycle-captor"]){
  const states=finalStates(B,policy);assert.ok(states.length>0);assert.equal(new Set(states.map(s=>JSON.stringify(s))).size,states.length);
  for(const {t,i,n,R,H} of states){const N=n.reduce((a,b)=>a+b,0),nr=n.map((v,j)=>v+Number(j===i));
   assert.ok(t>=3);assert.ok(t-2<(policy==="baseline"?3:(N+1)%3===0?9:3));
   assert.ok(nr.every(v=>v>=1&&v<N+1));if(policy!=="baseline")assert.ok(nr.every(v=>v===(N+1)/3));
   assert.equal(t+N+R.reduce((a,b)=>a+b,0)+1,B);assert.ok(H.every(v=>v%3===0));
  }
 }
});
test("independent elementary outcomes: 288 profiles x 512 equally likely draws",()=>{
 const sample=[...finalStates(10,"baseline").slice(0,3),...finalStates(19,"cycle-captor").slice(-3)];
 for(const s of sample)for(const bonus of [0,1,2])for(const mode of ["symmetric","asymmetric"]){
  const got=stagePayoffs(s,{bonus,mode});for(let m=0;m<8;m++){const expected=reference(s,bonus,mode,m);for(const k of Object.keys(expected))assert.deepEqual(got[k][m],expected[k]);}
 }
});
test("all 60 rows reproduce, exact integer comparison and witness consistency",()=>{
 const expected=JSON.parse(readFileSync(new URL("../experiments/three-team-stage-equilibria/results.json",import.meta.url),"utf8")).rows;
 const rows=runGrid();assert.equal(rows.length,60);assert.deepEqual(rows,expected);
 for(const row of rows)for(const v of Object.values(row.metrics)){assert.equal(v.zero+v.one+v.multiple,row.states);for(const e of Object.values(v.examples))assert.deepEqual(solvePure(e.payoffs),{regrets:e.regrets,equilibria:e.equilibria,minMaxRegret:e.minMaxRegret});}
});
