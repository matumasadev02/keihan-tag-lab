import test from "node:test";
import assert from "node:assert/strict";
import {evaluate,grid} from "../experiments/scoring-interaction-confirmation/solve.mjs";
import {longGrid,project} from "../experiments/scoring-paired-long-horizon/compare.mjs";
test("long paired grid and reachable fourth pair",()=>{
 assert.equal(grid().length,144);
 assert.deepEqual([22,24,26].map(B=>longGrid(B).length),[16,16,4]);
 assert.throws(()=>longGrid(28));
 const c={p:.75,a:.75,B:26,model:"S1_H2",kernel:"sticky",method:"role50"};
 const r=project(evaluate(c,"original","wait",false,true,"paired"),"paired");
 assert.ok(Math.abs(r.utilityA-.5)<1e-9);
 assert.equal(r.strict,0);assert.equal(r.gap,0);assert.equal(r.oddTerminalMass,0);
 assert.ok(Math.abs(r.fourthPairReach-.28770023584365845)<1e-9);
 assert.ok(Math.abs(r.active+r.innings+r.unused+2-c.B)<1e-9);
 assert.ok(r.reach.length===8);
});
