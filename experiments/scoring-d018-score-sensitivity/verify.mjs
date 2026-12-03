import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {run,compareBaseline,batches} from "./compare.mjs";
const id=process.argv[2];if(!Object.hasOwn(batches,id))throw Error("invalid batch");
const actual=run(id),saved=JSON.parse(readFileSync(new URL(id+".json",import.meta.url),"utf8"));
if(!batches[id].high){
 const baseline=JSON.parse(readFileSync(new URL("../scoring-d018-score-functions/results.json",import.meta.url),"utf8"));
 actual.baselineComparison=compareBaseline(actual.rows,baseline.rows);
}
function close(a,b,path="$"){
 assert.equal(typeof a,typeof b,path+" type");
 if(typeof a==="number"){assert.ok(Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=1e-10,path+": "+a+" vs "+b);return;}
 if(a===null||b===null){assert.equal(a,b,path);return;}
 if(typeof a==="object"){assert.equal(Array.isArray(a),Array.isArray(b),path+" array");assert.deepEqual(Object.keys(a).sort(),Object.keys(b).sort(),path+" keys");for(const k of Object.keys(a))close(a[k],b[k],path+"."+k);return;}
 assert.equal(a,b,path);
}
assert.equal(actual.rows.length,batches[id].high?6:48);
close(actual,saved);
console.log(id+": "+actual.rows.length+" rows verified");
