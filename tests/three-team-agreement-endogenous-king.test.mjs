import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {cases,evaluate,deterministic} from "../experiments/three-team-agreement-endogenous/solve.mjs";
import {key} from "../experiments/three-team-agreement-endogenous/grid.mjs";
import {compare} from "../experiments/three-team-agreement-hazard/grid.mjs";
const read=p=>JSON.parse(readFileSync(new URL(p,import.meta.url),"utf8")).rows;
test("R4e registered B13 kingmaking grid and unchanged baseline",()=>{const rows=read("../experiments/three-team-agreement-endogenous/B13-king.json"),base=read("../experiments/three-team-agreement-endogenous/B13.json"),cs=cases().filter(c=>c.share===3&&c.selection==="wait");assert.equal(rows.length,6);assert.equal(new Set(rows.map(x=>key(x.config))).size,6);for(const c of cs){const r=rows.find(x=>key(x.config)===key(c)),b=base.find(x=>key(x)===key(c));assert.ok(r);const d=r.kingDiagnostics;assert.equal(d.pursuitStates,b.pursuitStates);assert.ok(d.kingStates<=d.localImpossible&&d.selectedKingStates<=d.kingStates&&d.expectedKingVisits>=0&&d.expectedKingVisits<=b.forward.innings+1e-9);const {kingDiagnostics,...rest}=deterministic(evaluate(c,{king:true}));compare(rest,b);compare(kingDiagnostics,d);}});
