import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {allocation,cases,evaluate} from "../experiments/three-team-agreement-release/terminal.mjs";
import {compare} from "../experiments/three-team-agreement-hazard/grid.mjs";
test("terminal release accounting includes attributed simultaneous hit and hypothetical bilateral release",()=>{for(const hit of [[0],[0,1]]){assert.deepEqual(allocation(60,2,0,hit,"F3",[0]),{gain:[30,0,0],consumed:30});assert.deepEqual(allocation(60,2,0,hit,"F3",[1]),{gain:[42,0,0],consumed:18});assert.deepEqual(allocation(60,2,0,hit,"F3",[0,1]),{gain:[30,0,0],consumed:30});assert.deepEqual(allocation(60,2,0,hit,"Eprime",[0]),{gain:[42,18,0],consumed:0});}assert.deepEqual(allocation(60,2,null,[],"F2",[0]),{gain:[0,0,0],consumed:0});});
test("all registered synthetic terminal games reproduce and pure release equilibria satisfy deviations",()=>{const rows=JSON.parse(readFileSync(new URL("../experiments/three-team-agreement-release/terminal.json",import.meta.url),"utf8")).rows;assert.equal(rows.length,12);for(const [i,c] of cases().entries()){const r=evaluate(c);compare(r,rows[i]);for(const g of r.games)for(const e of g.equilibria??[])assert.ok(e.regrets.every(v=>v<=1e-10));}});
