import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {grid,evaluate} from "../experiments/scoring-interaction-confirmation/solve.mjs";
import {residualGrid} from "../experiments/scoring-residual-counterexamples/compare.mjs";
const c={p:.75,a:.75,B:21,model:"S1_H2",kernel:"sticky",method:"role50"};
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-10,`${a} vs ${b}`);
test("residual witness and unchanged legacy grid",()=>{
 assert.equal(grid().length,144);assert.equal(residualGrid().length,96);
 const old=evaluate(c,"original","wait",false),r=evaluate(c,"original","wait",false,true);
 const {witnesses,...metrics}=r.metrics;assert.deepEqual(metrics,old.metrics);
 assert.equal(old.metrics.witnesses,undefined);
 const w=witnesses[0];assert.deepEqual(w.log,[2,4]);assert.equal(w.t,4);assert.equal(w.z,1);
 close(w.gap,.7724609375);close(w.mass,.0008055381774902341);
 close(w.qH[1]-w.qH[0],w.gap);assert.equal(w.Rnow,6);assert.equal(w.Rcap,5);
 const e=evaluate({...c,method:"extra10"},"commonWait","wait",true,true);assert.equal(e.defense.length,5);
 assert.ok(e.defense.every(x=>x.lossA>=-1e-7&&x.lossB>=-1e-7));
 assert.throws(()=>evaluate(c,"original","wait",false,"yes"));
});
