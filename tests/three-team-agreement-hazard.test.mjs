import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {modes,cases,validateSaved,compare,key} from "../experiments/three-team-agreement-hazard/grid.mjs";
import {limits} from "../experiments/three-team-agreement-reachability/solve.mjs";
const read=p=>JSON.parse(readFileSync(new URL(p,import.meta.url),"utf8")).rows;
const baseline=read("../experiments/three-team-agreement-strategy/B13.json");
const all=()=>modes.flatMap(mode=>read("../experiments/three-team-agreement-hazard/"+mode+".json"));
test("matched 72 new hazard conditions have unchanged support graph and certified invariants",()=>{
 const rows=all();assert.equal(rows.length,72);assert.equal(new Set(rows.map(key)).size,72);
 for(const mode of modes)validateSaved(rows.filter(x=>x.mode===mode),mode,baseline,limits);
 assert.equal(rows.reduce((s,x)=>s+x.states,0),31266);
 const pick=(mode,model,share,selection)=>rows.find(x=>x.mode===mode&&x.model===model&&x.share===share&&x.selection===selection).forward;
 compare(pick("symmetric","M0",3,"wait").strictDelayProbability,.2076416015625);
 compare(pick("high","M0",5,"pursue").strictWaitProbability,.1416015625);
 compare(pick("low","M2",3,"wait").strictWaitProbability,.00018859282135963437);
 for(const x of rows.filter(x=>x.model==="M1"))assert.equal(x.forward.strictWaitProbability,0);
});
test("reject missing, duplicate, unresolved and changed hazard results",()=>{
 const rows=all().filter(x=>x.mode==="low");
 assert.throws(()=>cases("bogus"));
 assert.throws(()=>validateSaved(rows.slice(1),"low",baseline,limits));
 assert.throws(()=>validateSaved([rows[1],...rows.slice(1)],"low",baseline,limits));
 assert.throws(()=>validateSaved([{...rows[0],status:"unresolved"},...rows.slice(1)],"low",baseline,limits));
 assert.throws(()=>compare({...rows[0],states:rows[0].states+1},rows[0]));
 assert.throws(()=>compare({a:null},{a:0}));
});
