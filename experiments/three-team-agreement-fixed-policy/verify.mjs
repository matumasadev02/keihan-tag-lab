import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {deterministic} from "./solve.mjs";
import {limits} from "../three-team-agreement-reachability/solve.mjs";
export function compare(a,b){
 if(typeof a==="number")assert.ok(Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=1e-9,`${a} != ${b}`);
 else if(a&&typeof a==="object"){assert.deepEqual(Object.keys(a),Object.keys(b));for(const k of Object.keys(a))compare(a[k],b[k]);}
 else assert.equal(a,b);
}
const row=JSON.parse(readFileSync(process.argv[2],"utf8")),saved=JSON.parse(readFileSync(new URL("B"+row.B+".json",import.meta.url),"utf8")).groups;
const expected=saved.find(x=>x.model===row.model&&x.mode===row.mode&&x.policy===row.policy);
assert.ok(expected);assert.equal(row.status,"complete");compare(deterministic(row),expected);
assert.ok(Number.isFinite(row.elapsedMs)&&row.elapsedMs>=0&&row.elapsedMs<=limits.ms+1000);
assert.ok(Number.isFinite(row.maxRssMiB)&&row.maxRssMiB<limits.rssMiB);
console.log(JSON.stringify({B:row.B,model:row.model,mode:row.mode,policy:row.policy,states:row.states,terminalStates:row.terminalStates,edges:row.edges,elapsedMs:row.elapsedMs,maxRssMiB:row.maxRssMiB}));
