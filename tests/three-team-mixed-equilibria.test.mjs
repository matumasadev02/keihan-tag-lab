import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {profiles} from "../experiments/three-team-continuation/solve.mjs";
import {inspect,mixed} from "../experiments/three-team-mixed-equilibria/mixed.mjs";
import {runGrid} from "../experiments/three-team-mixed-equilibria/solve.mjs";
const near=(a,b,tol=1e-10)=>assert.ok(Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=tol,`${a} vs ${b}`);
function reference(payoffs,acts,p){
 const u=[0,0,0];for(let m=0;m<acts.length;m++){const w=acts[m].reduce((z,k,i)=>z*p[i][k],1);for(let i=0;i<3;i++)u[i]+=w*payoffs[m][i];}
 const values=p.map((a,i)=>a.map((_,k)=>acts.reduce((z,x,m)=>x[i]!==k?z:z+payoffs[m][i]*x.reduce((v,l,j)=>j===i?v:v*p[j][l],1),0)));
 return {u,values,regret:values.map((x,i)=>Math.max(0,Math.max(...x)-u[i]))};
}
test("cyclic mismatch needs all three players to mix; dominated actions excluded",()=>{
 const acts=profiles(0),payoffs=acts.map(a=>a.map((v,i)=>v===2?-1:Number(v!==a[(i+1)%3]%2)));
 const z=mixed(payoffs,acts,{runner:0}).chosen;for(const p of z.p){near(p[0],.5);near(p[1],.5);if(p.length===3)near(p[2],0);}
 near(z.maxRegret,0);assert.throws(()=>inspect(payoffs,acts,[[NaN,0],[1,0,0],[1,0,0]]));
});
test("all 16 rows reproduce, all 15 witnesses independently satisfy best responses",()=>{
 const saved=JSON.parse(readFileSync(new URL("../experiments/three-team-mixed-equilibria/results.json",import.meta.url),"utf8")).rows,old=JSON.parse(readFileSync(new URL("../experiments/three-team-continuation/results.json",import.meta.url),"utf8")).rows,rows=runGrid();
 const compare=(a,b)=>{if(typeof a==="number")near(a,b);else if(a&&typeof a==="object"){assert.deepEqual(Object.keys(a),Object.keys(b));for(const k of Object.keys(a))compare(a[k],b[k]);}else assert.equal(a,b);};
 compare(rows,saved);assert.equal(rows.length,16);assert.equal(rows.reduce((s,x)=>s+x.states,0),21540);assert.equal(rows.reduce((s,x)=>s+x.mixedStates,0),15);
 for(const x of rows){
  assert.ok(x.maxRegret<=1e-10&&x.maxSubgameRegret<=1e-8);
  const y=old.find(y=>["B","policy","bonus","mode","objective","selection"].every(k=>x[k]===y[k]));assert.ok(y);
  assert.equal(x.mixedStates,y.zeroPure);x.utility.forEach((u,i)=>near(u,y.utility[i]));
  for(const k of ["innings","unused","active","captures","extra","unequal","strictDelayProbability","strictWaitProbability"])near(x.forward[k],y.forward[k]);
  near(x.forward.mixedProbability,0);
  for(const e of x.examples){const acts=profiles(e.state.i),z=reference(e.payoffs,acts,e.p);assert.ok(e.p.some(a=>a.filter(v=>v>1e-9).length>1));for(let i=0;i<3;i++){near(z.u[i],e.utility[i]);near(z.regret[i],e.regret[i]);assert.ok(z.regret[i]<=1e-10);z.values[i].forEach((v,k)=>near(v,e.actionValues[i][k]));}for(const a of acts){const p=e.p.map((v,i)=>v.map((_,k)=>Number(k===a[i])));assert.ok(inspect(e.payoffs,acts,p).maxRegret>1e-12);}}
 }
});
