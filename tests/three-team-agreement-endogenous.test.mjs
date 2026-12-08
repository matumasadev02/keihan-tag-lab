import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {consent} from "../experiments/three-team-agreement-endogenous/consent.mjs";
import {cases,enumerate,deterministic} from "../experiments/three-team-agreement-endogenous/reach.mjs";
import {limits} from "../experiments/three-team-agreement-reachability/solve.mjs";
import {compare} from "../experiments/three-team-agreement-hazard/grid.mjs";
test("all sign patterns, pure selection and runner payoff",()=>{for(const a of [-.1,0,.1])for(const b of [-.1,0,.1])for(const selection of ["agree-first","disagree-first"]){const r=consent([.5,.5,.5],[.5-a-b,.5+a,.5+b],0,selection);assert.equal(r.established,selection==="agree-first"&&a>=0&&b>=0);assert.ok(r.equilibria.some(p=>p[0]===0&&p[1]===0));assert.ok(r.maxRegret<=1e-10);assert.equal(r.utility[0],r.established?.5-a-b:.5);}});
test("all B13 structural references and explicit budget stop",()=>{const rows=JSON.parse(readFileSync(new URL("../experiments/three-team-agreement-endogenous/B13-reach.json",import.meta.url),"utf8")).rows;assert.equal(rows.length,6);for(const c of cases()){const r=rows.find(x=>x.model===c.model&&x.share===c.share);assert.equal(r.status,"complete");assert.equal(r.pursuitStates,2*r.consentStates);assert.equal(r.consentEdges,4*r.consentStates);assert.equal(r.keys,3*r.consentStates+r.terminalStates);assert.ok(r.keys<=limits.states&&r.edges<=limits.edges);}compare(deterministic(enumerate(cases()[2])),rows[2]);const stop=enumerate(cases()[0],{budget:{...limits,states:4}});assert.equal(stop.status,"unresolved");assert.equal(stop.keys,4);assert.equal(stop.countsAreLowerBounds,true);});
