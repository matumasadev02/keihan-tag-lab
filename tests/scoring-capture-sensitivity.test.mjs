import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runCaptureSensitivity} from "../experiments/scoring-capture-sensitivity/solve.mjs";
const reference=JSON.parse(readFileSync(new URL("../experiments/scoring-incentive-isolation/results.json",import.meta.url),"utf8"));
test("capture sensitivity boundary and reference",()=>{
 for(const a of [0,.5,1]){
 const r=runCaptureSensitivity(reference,"wait",a,[14]);
 assert.equal(r.validation.conditions,48);
 assert.equal(r.validation.referenceUtilityChecks,a===.5?48:0);
 assert.deepEqual(r.captureMatrix,a===0?[[0,0],[0,0]]:a===1?[[1,1],[1,1]]:[[.25,.75],[.75,1]]);
 assert.ok(r.rows.filter(x=>x.stop==="fixed2").every(x=>x.matchProbability[3]===0));
 }
 assert.throws(()=>runCaptureSensitivity(reference,"wait",2));
});
