import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runSensitivity} from "../experiments/scoring-initial-opportunity/solve.mjs";
const reference=JSON.parse(readFileSync(new URL("../experiments/scoring-incentive-isolation/results.json",import.meta.url),"utf8"));
test("initial-opportunity sensitivity: baseline and boundary probabilities",()=>{
 for(const p of [0,.5,1]){
  const r=runSensitivity(reference,"wait",p,[14]);
  assert.equal(r.validation.conditions,48);
  assert.equal(r.validation.forwardChecks,96);
  assert.equal(r.validation.swapChecks,48);
  assert.equal(r.validation.referenceUtilityChecks,p===.5?48:0);
  assert.equal(r.validation.referenceStatisticsChecks,p===.5?48:0);
  const maxStrict=method=>Math.max(...r.rows.filter(x=>x.method===method&&x.stop==="D016").map(x=>x.matchProbability[3]));
  assert.ok(Math.abs(maxStrict("sum")-({0:0,0.5:.245,1:.61125})[p])<1e-7);
  assert.ok(Math.abs(maxStrict("extra25")-({0:0,0.5:.125,1:.5625})[p])<1e-7);
  assert.equal(maxStrict("role50"),0);
  assert.equal(maxStrict("extra0"),0);
  assert.ok(r.rows.filter(x=>x.stop==="fixed2").every(x=>x.matchProbability[3]===0));
 }
 assert.throws(()=>runSensitivity(reference,"wait",.2,[14]));
 assert.throws(()=>runSensitivity(reference,"wait",.5,[14,14]));
});
