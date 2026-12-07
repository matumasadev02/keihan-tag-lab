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

test("B16 matched 72 hazard cases and support graph",()=>{
 const baseline16=["B16-M0","B16-M1","B16-M2-low","B16-M2-high"].flatMap(n=>read("../experiments/three-team-agreement-strategy/"+n+".json"));
 const rows=modes.flatMap(mode=>read("../experiments/three-team-agreement-hazard/B16-"+mode+".json"));
 assert.equal(rows.length,72);assert.equal(new Set(rows.map(key)).size,72);
 for(const mode of modes)validateSaved(rows.filter(x=>x.mode===mode),mode,baseline16,limits,16);
 assert.equal(rows.reduce((s,x)=>s+x.states,0),403020);
 const pick=(mode,model,share,selection)=>rows.find(x=>x.mode===mode&&x.model===model&&x.share===share&&x.selection===selection).forward;
 compare(pick("high","M0",5,"wait").strictWaitProbability,.2353990947558845);
 compare(pick("low","M2",5,"wait").strictWaitProbability,.05597421011395909);
 compare(pick("symmetric","M2",2,"wait").strictWaitProbability,.003725990653038025);
 for(const x of rows.filter(x=>x.model==="M1"))assert.equal(x.forward.strictWaitProbability,0);
 assert.throws(()=>cases("low",20));
 assert.throws(()=>validateSaved(rows.filter(x=>x.mode==="low"),"low",baseline16,limits,13));
});

test("B19 matched 72 hazard cases and support graph",()=>{
 const baseline19=["B19-M0-zero","B19-M0-twenty","B19-M0-thirty","B19-M0-fifty","B19-M1","B19-M2-low","B19-M2-high"].flatMap(n=>read("../experiments/three-team-agreement-strategy/"+n+".json"));
 const rows=modes.flatMap(mode=>read("../experiments/three-team-agreement-hazard/B19-"+mode+".json"));
 assert.equal(rows.length,72);assert.equal(new Set(rows.map(key)).size,72);
 for(const mode of modes)validateSaved(rows.filter(x=>x.mode===mode),mode,baseline19,limits,19);
 assert.equal(rows.reduce((s,x)=>s+x.states,0),910854);
 assert.equal(rows.reduce((s,x)=>s+x.mixedStates,0),843);
 assert.equal(rows.filter(x=>x.forward.strictWaitProbability>0).length,27);
 assert.equal(rows.filter(x=>x.forward.strictDelayProbability>0).length,40);
 const pick=(mode,model,share,selection)=>rows.find(x=>x.mode===mode&&x.model===model&&x.share===share&&x.selection===selection).forward;
 compare(pick("high","M0",0,"wait").strictWaitProbability,.0086517333984375);
 compare(pick("low","M1",5,"wait").strictWaitProbability,.08211477639781606);
 compare(pick("low","M2",3,"wait").strictWaitProbability,.000002084082906250728);
 compare(pick("high","M1",5,"wait").strictWaitProbability,.09949239095052087);
 assert.throws(()=>validateSaved(rows.filter(x=>x.mode==="low"),"low",baseline19,limits,16));
});
