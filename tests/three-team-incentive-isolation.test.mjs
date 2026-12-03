import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runGrid} from "../experiments/three-team-incentive-isolation/solve.mjs";
const near=(a,b)=>assert.ok(Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=1e-10,`${a} vs ${b}`);
test("96 factorial rows reproduce; all subgames verified; matched reference and fixed-three control",()=>{
 const read=p=>JSON.parse(readFileSync(new URL(p,import.meta.url),"utf8")).rows;
 const saved=read("../experiments/three-team-incentive-isolation/results.json"),old=read("../experiments/three-team-mixed-equilibria/results.json"),rows=runGrid();
 const compare=(a,b)=>{if(typeof a==="number")near(a,b);else if(a&&typeof a==="object"){assert.deepEqual(Object.keys(a),Object.keys(b));for(const k of Object.keys(a))compare(a[k],b[k]);}else assert.equal(a,b);};
 compare(rows,saved);assert.equal(rows.length,96);
 assert.equal(rows.reduce((s,x)=>s+x.states,0),96012);
 const common=["innings","unused","active","captures","extra","unequal","strictDelayProbability","strictWaitProbability","mixedProbability"];let matched=0,control=0;
 for(const x of rows){
  assert.equal(x.status,"verified");assert.ok(x.maxRegret<=1e-10&&x.maxSubgameRegret<=1e-8);
  if(x.policy!=="baseline")near(x.forward.unequal,0);
  if(x.policy==="fixed-three"){near(x.forward.innings,3);near(x.forward.extra,0);}
  if(x.priority==="captor"&&x.bonus===1&&x.objective==="roleRank"&&x.policy!=="fixed-three"){const y=old.find(y=>["B","policy","bonus","objective","mode","selection"].every(k=>y[k]===x[k]));assert.ok(y);for(const k of common)near(x.forward[k],y.forward[k]);x.utility.forEach((v,j)=>near(v,y.utility[j]));matched++;}
  if(x.B===12&&x.policy==="fixed-three"){const y=rows.find(y=>y.policy==="cycle-captor"&&["B","priority","bonus","objective","mode","selection"].every(k=>y[k]===x[k]));assert.ok(y);for(const k of common)near(x.forward[k],y.forward[k]);x.utility.forEach((v,j)=>near(v,y.utility[j]));control++;}
 }
 assert.equal(matched,8);assert.equal(control,16);
 const focal=rows.filter(x=>x.B===16&&x.policy==="baseline"&&x.selection==="wait"&&x.bonus===1&&x.objective==="roleRank");
 near(focal.find(x=>x.priority==="captor").forward.strictDelayProbability,.030583620071411133);
 near(focal.find(x=>x.priority==="uniform").forward.strictDelayProbability,.001659393310546875);
 assert.ok(rows.filter(x=>x.policy!=="baseline").every(x=>x.strictDelayStates===0&&x.strictWaitStates===0));
});
