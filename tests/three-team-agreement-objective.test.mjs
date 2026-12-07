import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {compare,key} from "../experiments/three-team-agreement-hazard/grid.mjs";
import {objectives,cases,validateSaved} from "../experiments/three-team-agreement-objective/grid.mjs";
const read=p=>JSON.parse(readFileSync(new URL(p,import.meta.url),"utf8")).rows;
const baseline=read("../experiments/three-team-agreement-strategy/B13.json");
const rows=o=>read("../experiments/three-team-agreement-objective/B13-"+o+".json");
test("B13 objectives: 72 matched cases, support graph and utility normalization",()=>{
 const all=objectives.flatMap(rows);assert.equal(all.length,72);assert.equal(new Set(all.map(key)).size,72);
 for(const o of objectives)validateSaved(rows(o),o,baseline);
 assert.equal(all.reduce((s,x)=>s+x.states,0),31266);
 assert.equal(all.reduce((s,x)=>s+x.mixedStates,0),21);
 assert.deepEqual(objectives.map(o=>rows(o).filter(x=>x.forward.strictWaitProbability>0).length),[3,1,1]);
 assert.deepEqual(objectives.map(o=>rows(o).filter(x=>x.forward.strictDelayProbability>0).length),[5,1,3]);
 const f=rows("sumWin").find(x=>x.model==="M0"&&x.share===5&&x.selection==="wait").forward;
 compare(f.strictWaitProbability,0);compare(f.strictDelayProbability,.3580729166666667);
});
test("objective grid rejects bad cases and normalization",()=>{
 const r=rows("roleWin");
 assert.throws(()=>cases("roleRank"));assert.throws(()=>cases("sumWin",20));
 assert.throws(()=>validateSaved(r.slice(1),"roleWin",baseline));
 assert.throws(()=>validateSaved([r[1],...r.slice(1)],"roleWin",baseline));
 assert.throws(()=>validateSaved([{...r[0],status:"unresolved"},...r.slice(1)],"roleWin",baseline));
 assert.throws(()=>validateSaved([{...r[0],states:r[0].states+1,expanded:r[0].expanded+1},...r.slice(1)],"roleWin",baseline));
 assert.throws(()=>validateSaved([{...r[0],forward:{...r[0].forward,utility:[.5,.5,.5]},utility:[.5,.5,.5]},...r.slice(1)],"roleWin",baseline));
 assert.throws(()=>validateSaved(r,"sumWin",baseline));
});

test("B16 objectives: 72 matched cases, support graph and utility normalization",()=>{
 const base16=["B16-M0","B16-M1","B16-M2-low","B16-M2-high"].flatMap(n=>read("../experiments/three-team-agreement-strategy/"+n+".json"));
 const rows16=o=>read("../experiments/three-team-agreement-objective/B16-"+o+".json");
 const all=objectives.flatMap(rows16);assert.equal(all.length,72);assert.equal(new Set(all.map(key)).size,72);
 for(const o of objectives)validateSaved(rows16(o),o,base16,16);
 assert.equal(all.reduce((s,x)=>s+x.states,0),403020);
 assert.equal(all.reduce((s,x)=>s+x.mixedStates,0),63);
 assert.deepEqual(objectives.map(o=>rows16(o).filter(x=>x.forward.strictWaitProbability>0).length),[7,4,3]);
 assert.deepEqual(objectives.map(o=>rows16(o).filter(x=>x.forward.strictDelayProbability>0).length),[9,4,2]);
 const f=rows16("sumWin").find(x=>x.model==="M0"&&x.share===5&&x.selection==="wait").forward;
 compare(f.strictWaitProbability,.1263427734375);compare(f.strictDelayProbability,.28769445419311523);
 const g=rows16("sumRank").find(x=>x.model==="M2"&&x.share===5&&x.selection==="wait").forward;
 compare(g.strictWaitProbability,.156402587890625);
 assert.throws(()=>validateSaved(rows16("roleWin"),"roleWin",baseline));
 assert.throws(()=>validateSaved(rows("roleWin"),"roleWin",base16,16));
 assert.throws(()=>validateSaved(rows16("roleWin"),"roleWin",baseline,16));
});

test("B19 objectives: 72 matched cases, support graph and utility normalization",()=>{
 const base19=["B19-M0-zero","B19-M0-twenty","B19-M0-thirty","B19-M0-fifty","B19-M1","B19-M2-low","B19-M2-high"].flatMap(n=>read("../experiments/three-team-agreement-strategy/"+n+".json"));
 const rows19=o=>read("../experiments/three-team-agreement-objective/B19-"+o+".json");
 const all=objectives.flatMap(rows19);assert.equal(all.length,72);assert.equal(new Set(all.map(key)).size,72);
 for(const o of objectives)validateSaved(rows19(o),o,base19,19);
 assert.equal(all.reduce((s,x)=>s+x.states,0),910854);
 assert.equal(all.reduce((s,x)=>s+x.mixedStates,0),356);
 assert.deepEqual(objectives.map(o=>rows19(o).filter(x=>x.forward.strictWaitProbability>0).length),[10,6,5]);
 assert.deepEqual(objectives.map(o=>rows19(o).filter(x=>x.forward.strictDelayProbability>0).length),[10,10,6]);
 const pick=(o,m,s,sel)=>rows19(o).find(x=>x.model===m&&x.share===s&&x.selection===sel).forward;
 compare(pick("roleWin","M0",5,"pursue").strictWaitProbability,.6442516895830036);
 compare(pick("sumRank","M1",5,"wait").strictWaitProbability,.179839025844227);
 compare(pick("sumWin","M0",5,"wait").strictDelayProbability,.37695445865392707);
 assert.throws(()=>validateSaved(rows19("roleWin"),"roleWin",baseline));
 assert.throws(()=>validateSaved(rows("roleWin"),"roleWin",base19,19));
 assert.throws(()=>validateSaved(rows19("roleWin"),"roleWin",baseline,19));
});
