import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {pairedScore,grid,evaluate,SCORE_MODELS} from "../experiments/scoring-interaction-confirmation/solve.mjs";
import {conditions,fixedLogs,fixedSummary,run,summarize} from "../experiments/scoring-d018-score-functions/compare.mjs";
test("exact points, ties, roles and capture boundary",()=>{
 assert.equal(pairedScore([4,5],"S1_H2").margin,-20);
 assert.equal(pairedScore([4,5],"S4_H3_2").margin,-36);
 assert.equal(pairedScore([4,5],"S1_H3_2").margin,-28);
 for(const {id} of SCORE_MODELS){assert.equal(pairedScore([5,5],id).utility,.5);assert.equal(pairedScore([4,5],id,1).margin,-pairedScore([4,5],id).margin);}
 assert.throws(()=>pairedScore([2,3,4],"S1_H2"));
 assert.equal(grid().length,144);assert.equal(conditions().length,80);
 assert.throws(()=>evaluate(conditions()[0]));
});
test("fixed logs and saved endogenous results",()=>{
 const saved=JSON.parse(readFileSync(new URL("../experiments/scoring-d018-score-functions/results.json",import.meta.url),"utf8"));
 assert.deepEqual(fixedSummary(fixedLogs()),saved.fixed);
 const rows=run();const close=(a,b)=>{if(typeof a==="number"){assert.ok(Math.abs(a-b)<1e-7);return;}if(a&&typeof a==="object"){assert.deepEqual(Object.keys(a),Object.keys(b));for(const k of Object.keys(a))close(a[k],b[k]);return;}assert.equal(a,b);};
 close(rows,saved.rows);close(summarize(rows),saved.summary);
});
