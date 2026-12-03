import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {roleScore,compare,evaluate,runGrid} from "../experiments/three-team-cycle-aggregation/solve.mjs";
const read=p=>JSON.parse(readFileSync(new URL(p,import.meta.url),"utf8")).rows;
function check(a,b,path="row"){
 if(typeof b==="number"){assert.ok(Number.isFinite(a)&&Math.abs(a-b)<=1e-10,path+": "+a+" vs "+b);return;}
 if(b===null||typeof b!=="object"){assert.equal(a,b,path);return;}
 assert.ok(a!==null&&typeof a==="object",path);assert.equal(Array.isArray(a),Array.isArray(b));assert.deepEqual(Object.keys(a).sort(),Object.keys(b).sort(),path);
 for(const k of Object.keys(b))check(a[k],b[k],path+"."+k);
}
test("exact fractions, unplayed role and ties",()=>{
 assert.equal(compare(roleScore(1,2,1,2),roleScore(2,4,2,4)),0);
 assert.equal(compare(roleScore(3,0,1,2),roleScore(0,5,1,2)),1);
 assert.equal(roleScore(1,0,1,0),null);assert.throws(()=>compare(null,[1n,1n]));
 assert.throws(()=>roleScore(1,0,-1,2));
 assert.equal(compare(roleScore(9007199254740991,0,2,4),roleScore(9007199254740990,0,2,4)),1);
});
test("cycle boundary and normal terminal invariants",()=>{
 const e=(B,p,policy="cycle-captor")=>evaluate({B,hazards:[p,p,p],initial:0,policy});
 for(const policy of ["cycle-captor","cycle-uniform","cycle-fixed"]){
 check(e(14,1,policy).innings,3);check(e(16,1,policy).innings,6);
 check(e(16,0,policy).innings,3);check(e(19,0,policy).innings,6);
 check(e(19,0,policy).unused,0);check(e(19,1,policy).unequalRunnerProbability,0);
 }
 assert.throws(()=>evaluate({B:10,hazards:[0,,0]}));
});
test("all 400 saved rows and 60 independent 3A reference rows",()=>{
 const rows=runGrid(),saved=read("../experiments/three-team-cycle-aggregation/results.json"),base=read("../experiments/three-team-fixed-policy/results.json");
 assert.equal(rows.length,400);assert.equal(saved.length,400);assert.equal(base.length,60);
 check(rows,saved);
 const original=rows.filter(x=>x.policy==="baseline"&&x.B<=14);assert.equal(original.length,60);
 original.forEach((a,i)=>{const z=base[i];for(const k of ["B","hazards","initial","innings","active","unused","captures","extraProbability","unequalRunnerProbability","runnerCounts","hunterCounts","runnerPoints","hunterPoints","finishCounts"])check(a[k],z[k],k);check(a.sumUtility,z.utility);check(a.sumWin,z.winShare);});
 for(const a of rows.filter(x=>x.initial==="uniform"&&x.hazards.every(v=>v===x.hazards[0])))for(const k of ["sumUtility","roleUtility"])check(a[k],[.5,.5,.5],k);
 for(const a of rows.filter(x=>x.policy!=="baseline"))check(a.unequalRunnerProbability,0);
});
