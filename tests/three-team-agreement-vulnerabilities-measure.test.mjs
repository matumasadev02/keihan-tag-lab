import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {cases,m0Cases,evaluateLocal} from "../experiments/three-team-agreement-vulnerabilities/measure.mjs";
import {evaluate,deterministic} from "../experiments/three-team-agreement-strategy/solve.mjs";
import {compare,key} from "../experiments/three-team-agreement-hazard/grid.mjs";
const read=p=>JSON.parse(readFileSync(new URL(p,import.meta.url),"utf8")).rows;
test("R4 B13 diagnostic grid and baseline invariance",()=>{
 const rows=read("../experiments/three-team-agreement-vulnerabilities/B13.json"),base=read("../experiments/three-team-agreement-strategy/B13.json");
 assert.equal(rows.length,12);assert.equal(new Set(rows.map(x=>key(x.config))).size,12);
 for(const c of cases()){const r=rows.find(x=>key(x.config)===key(c));assert.ok(r);assert.equal(r.status,"verified");compare(r.base,base.find(x=>key(x)===key(c)));assert.equal(r.metrics.states,r.base.states);for(const k of ["weakPair","strictPair","hunterWeakPair","hunterStrictPair","king","localImpossible"])assert.ok(r.metrics[k]>=0&&r.metrics[k]<=r.metrics.states);}
 const c=cases()[0],r=evaluateLocal(c);compare(r,rows.find(x=>key(x.config)===key(c)));compare(r.base,deterministic(evaluate(c)));
});

test("R4 B19 M1/M2 registered subset and baseline invariance",()=>{
 const rows=read("../experiments/three-team-agreement-vulnerabilities/B19.json"),base=["B19-M1","B19-M2-low","B19-M2-high"].flatMap(n=>read("../experiments/three-team-agreement-strategy/"+n+".json"));
 assert.equal(rows.length,12);assert.equal(new Set(rows.map(x=>key(x.config))).size,12);for(const c of cases(19)){const r=rows.find(x=>key(x.config)===key(c));assert.ok(r);assert.equal(r.status,"verified");compare(r.base,base.find(x=>key(x)===key(c)));assert.equal(r.metrics.states,r.base.states);for(const k of ["weakPair","strictPair","hunterWeakPair","hunterStrictPair","king","localImpossible"])assert.ok(r.metrics[k]>=0&&r.metrics[k]<=r.metrics.states);}
 assert.equal(rows.reduce((s,r)=>s+r.metrics.hunterStrictPair,0),64);assert.throws(()=>cases(20));
});

test("R4 B19 M0 L2/L3 references and invariant baseline",()=>{const rows=read("../experiments/three-team-agreement-vulnerabilities/B19-M0.json"),base=["B19-M0-zero","B19-M0-thirty","B19-M0-fifty"].flatMap(n=>read("../experiments/three-team-agreement-strategy/"+n+".json"));for(const o of ["roleWin","sumRank","sumWin"])base.push(...read("../experiments/three-team-agreement-objective/B19-"+o+".json"));assert.equal(rows.length,12);assert.equal(new Set(rows.map(x=>key(x.config))).size,12);for(const c of m0Cases()){const r=rows.find(x=>key(x.config)===key(c));assert.ok(r);assert.equal(r.status,"verified");compare(r.base,base.find(x=>key(x)===key(c)));assert.equal(r.metrics.states,r.base.states);for(const k of ["weakPair","strictPair","hunterWeakPair","hunterStrictPair","king","localImpossible"])assert.ok(r.metrics[k]>=0&&r.metrics[k]<=r.metrics.states);}assert.equal(rows.reduce((s,r)=>s+r.metrics.states,0),151476);assert.equal(rows.reduce((s,r)=>s+r.metrics.hunterStrictPair,0),934);});
