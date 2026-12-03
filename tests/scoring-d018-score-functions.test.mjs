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
function close(a,b,path="$"){
 assert.equal(typeof a,typeof b,path+" type");
 if(typeof a==="number"){
  assert.ok(Number.isFinite(a)&&Number.isFinite(b),path+" finite");
  assert.ok(Math.abs(a-b)<=1e-10,path+": "+a+" vs "+b);return;
 }
 if(a===null||b===null){assert.equal(a,b,path);return;}
 if(typeof a==="object"){
  assert.equal(Array.isArray(a),Array.isArray(b),path+" array");
  assert.deepEqual(Object.keys(a).sort(),Object.keys(b).sort(),path+" keys");
  for(const k of Object.keys(a))close(a[k],b[k],path+"."+k);
  return;
 }
 assert.equal(a,b,path);
}
test("comparison rejects null coercion, shape differences and nonfinite numbers",()=>{
 for(const [a,b] of [[0,null],[null,0],[{},[]],[{a:0},{}],[0,1e-8],[NaN,NaN],[Infinity,Infinity]])assert.throws(()=>close(a,b));
 close({a:[0,null,1]}, {a:[1e-12,null,1]});
});
test("fixed logs and all saved endogenous rows",()=>{
 const saved=JSON.parse(readFileSync(new URL("../experiments/scoring-d018-score-functions/results.json",import.meta.url),"utf8"));
 const mode="original",tie="wait",defense=true;
 const rows=run(mode,tie,defense);
 assert.equal(rows.length,80);
 assert.deepEqual(fixedSummary(fixedLogs()),saved.fixed);
 close({mode,tie,defense,summary:summarize(rows),fixed:fixedSummary(fixedLogs()),rows},saved);
});
