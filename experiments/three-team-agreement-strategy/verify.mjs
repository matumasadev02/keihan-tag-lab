import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {deterministic} from "./solve.mjs";
import {limits} from "../three-team-agreement-reachability/solve.mjs";
function compare(a,b){
 if(typeof a==="number")assert.ok(Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=1e-9,`${a} != ${b}`);
 else if(a&&typeof a==="object"){assert.deepEqual(Object.keys(a),Object.keys(b));for(const k of Object.keys(a))compare(a[k],b[k]);}
 else assert.equal(a,b);
}
const row=JSON.parse(readFileSync(process.argv[2],"utf8"));
const file=row.B===19?(row.model==="M0"?"B19-M0-"+({0:"zero",2:"twenty",3:"thirty",5:"fifty"}[row.share]):row.model==="M2"?(row.share<=2?"B19-M2-low":"B19-M2-high"):"B19-M1"):row.B===13?"B13":row.model==="M2"?(row.share<=2?"B16-M2-low":"B16-M2-high"):"B16-"+row.model;
const saved=JSON.parse(readFileSync(new URL(file+".json",import.meta.url),"utf8")).rows;
const expected=saved.find(x=>x.B===row.B&&x.model===row.model&&x.share===row.share&&x.selection===row.selection);
assert.ok(expected);assert.equal(row.status,"verified",JSON.stringify({reason:row.reason,stage:row.stage}));
compare(deterministic(row),expected);
assert.ok(Number.isFinite(row.elapsedMs)&&row.elapsedMs>=0&&row.elapsedMs<=limits.ms+1000);
assert.ok(Number.isFinite(row.maxRssMiB)&&row.maxRssMiB<limits.rssMiB);
console.log(JSON.stringify({B:row.B,model:row.model,share:row.share,selection:row.selection,states:row.states,terminalStates:row.terminalStates,edges:row.edges,workEdges:row.workEdges,elapsedMs:row.elapsedMs,maxRssMiB:row.maxRssMiB,maxRegret:row.maxRegret,maxSubgameRegret:row.maxSubgameRegret}));
