import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {cases,enumerate,deterministic} from "../experiments/three-team-agreement-endogenous/reach.mjs";
import {limits} from "../experiments/three-team-agreement-reachability/solve.mjs";
import {compare} from "../experiments/three-team-agreement-hazard/grid.mjs";
const rows=B=>JSON.parse(readFileSync(new URL("../experiments/three-team-agreement-endogenous/B"+B+"-reach.json",import.meta.url),"utf8")).rows;
test("R3 long-budget preflight and fallback retain all budget stops",()=>{for(const B of [16,19]){const rs=rows(B);assert.equal(rs.length,6);for(const c of cases(B)){const r=rs.find(x=>x.model===c.model&&x.share===c.share);assert.ok(r);assert.equal(r.keys,r.consentStates+r.pursuitStates+r.terminalStates);assert.equal(r.edges,r.consentEdges+r.pursuitEdges);assert.ok(r.edges<=limits.edges&&r.keys<=limits.states);if(B===16&&c.model==="M1"){assert.equal(r.status,"complete");assert.equal(r.pursuitStates,2*r.consentStates);assert.equal(r.expandedConsent,r.consentStates);assert.equal(r.expandedPursuit,r.pursuitStates);}else{assert.equal(r.status,"unresolved");assert.equal(r.reason,"states");assert.equal(r.keys,limits.states);assert.equal(r.countsAreLowerBounds,true);}}}});
