import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {cases,evaluateLocal} from "../experiments/three-team-agreement-vulnerabilities/measure.mjs";
import {evaluate,deterministic} from "../experiments/three-team-agreement-strategy/solve.mjs";
import {compare,key} from "../experiments/three-team-agreement-hazard/grid.mjs";
const read=p=>JSON.parse(readFileSync(new URL(p,import.meta.url),"utf8")).rows;
test("R4 B13 diagnostic grid and baseline invariance",()=>{
 const rows=read("../experiments/three-team-agreement-vulnerabilities/B13.json"),base=read("../experiments/three-team-agreement-strategy/B13.json");
 assert.equal(rows.length,12);assert.equal(new Set(rows.map(x=>key(x.config))).size,12);
 for(const c of cases()){const r=rows.find(x=>key(x.config)===key(c));assert.ok(r);assert.equal(r.status,"verified");compare(r.base,base.find(x=>key(x)===key(c)));assert.equal(r.metrics.states,r.base.states);for(const k of ["weakPair","strictPair","hunterWeakPair","hunterStrictPair","king","localImpossible"])assert.ok(r.metrics[k]>=0&&r.metrics[k]<=r.metrics.states);}
 const c=cases()[0],r=evaluateLocal(c);compare(r,rows.find(x=>key(x.config)===key(c)));compare(r.base,deterministic(evaluate(c)));
});
