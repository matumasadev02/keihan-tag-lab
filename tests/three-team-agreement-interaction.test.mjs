import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {validate,cases} from "../experiments/three-team-agreement-interaction/grid.mjs";
const rows=B=>JSON.parse(readFileSync(new URL("../experiments/three-team-agreement-interaction/B"+B+".json",import.meta.url),"utf8")).rows;
test("R2 limited grid and invariants",()=>{for(const B of [13,16,19]){const a=rows(B);validate(a,B);assert.throws(()=>validate(a.slice(1),B));}assert.throws(()=>cases(20));});
