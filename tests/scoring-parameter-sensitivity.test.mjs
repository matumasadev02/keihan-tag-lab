import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runParameterSensitivity} from "../experiments/scoring-parameter-sensitivity/solve.mjs";
const reference=JSON.parse(readFileSync(new URL("../experiments/scoring-incentive-isolation/results.json",import.meta.url),"utf8"));
test("parameter sensitivity baseline reference and weight candidates",()=>{
 const r=runParameterSensitivity(reference,"weights");
 assert.equal(r.validation.conditions,360);
 assert.equal(r.validation.referenceUtilityChecks,144);
 assert.equal(r.validation.referenceStatisticsChecks,144);
 assert.equal(r.validation.swapChecks,360);
 assert.equal(r.validation.forwardChecks,720);
 const max=(method,key)=>Math.max(...r.rows.filter(x=>x.method===method&&x.stop==="D016").map(x=>key(x)));
 assert.ok(Math.abs(max("role50",x=>x.matchProbability[3])-.058244364224374276)<1e-7);
 assert.ok(Math.abs(max("extra10",x=>x.matchProbability[3])-.125)<1e-7);
 assert.throws(()=>runParameterSensitivity(reference,"unknown"));
});
