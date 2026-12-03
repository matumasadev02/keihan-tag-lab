import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {run} from "./compare.mjs";
const saved=JSON.parse(readFileSync(new URL("./results.json",import.meta.url),"utf8"));
assert.deepEqual(run(),saved);
console.log("rank structure: all fixed-log counts, thresholds and witnesses verified");
