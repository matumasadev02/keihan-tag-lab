import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {configs,limits,roots,edges,actions,split,sum} from "../experiments/three-team-agreement-reachability/solve.mjs";
import {compare} from "../experiments/three-team-agreement-hazard/grid.mjs";
const rows=JSON.parse(readFileSync(new URL("../experiments/three-team-agreement-simultaneous/reachability.json",import.meta.url),"utf8")).rows;
test("R1 preflight grid retains resource stops",()=>{
 const expected=configs([13,16,19]);assert.equal(rows.length,36);
 const key=x=>[x.B,x.model,x.share].join(":");assert.equal(new Set(rows.map(key)).size,36);
 for(const c of expected){const x=rows.find(r=>key(r)===key(c));assert.ok(x);assert.equal(x.simultaneous,"equal");assert.equal(x.mode,c.mode);assert.equal(x.bonus,c.bonus);assert.ok(x.states+x.terminalStates<=limits.states&&x.edges<=limits.edges);
 if(x.B===19&&x.model==="M0"&&x.share!==5){assert.equal(x.status,"unresolved");assert.equal(x.reason,"states");assert.equal(x.countsAreLowerBounds,true);assert.equal(x.states+x.terminalStates,limits.states);}
 else {assert.equal(x.status,"complete");assert.equal(x.states,x.expanded);}
 }
});
test("equal dual success changes only gain and accumulated H, never capture attribution or next role",()=>{
 for(const c of configs([13]))for(const s of roots(c))for(const a of actions(s.i,s.cap)){
 const before=edges(c,s,a),after=edges({...c,simultaneous:"equal"},s,a);assert.equal(before.length,after.length);
 for(let i=0;i<before.length;i++){
 const x=before[i],y=after[i];for(const k of ["w","L","c","hit"])compare(x[k],y[k]);
 const {H:h1,...v1}=x.state??x.terminal,{H:h2,...v2}=y.state??y.terminal;compare(v1,v2);
 assert.equal(sum(x.gain),sum(y.gain));if(y.hit.length===2){for(const j of y.hit)assert.equal(y.gain[j],30*s.cap/2);}else compare(x.gain,y.gain);
 }
 }
});

import {validate as validateStrategy} from "../experiments/three-team-agreement-simultaneous/grid.mjs";
test("R1 strategy grid: verified and preflight stops remain distinct",()=>{
 const all=[13,16,19].flatMap(B=>{const a=JSON.parse(readFileSync(new URL("../experiments/three-team-agreement-simultaneous/B"+B+".json",import.meta.url),"utf8")).rows;validateStrategy(a,rows,B);return a;});
 assert.equal(all.length,72);assert.equal(all.filter(x=>x.status==="verified").length,66);assert.equal(all.filter(x=>x.status==="unresolved").length,6);
 assert.equal(all.filter(x=>x.status==="verified").reduce((s,x)=>s+x.states,0),743856);
 const a=all.filter(x=>x.B===19);assert.throws(()=>validateStrategy(a.slice(1),rows,19));const i=a.findIndex(x=>x.status==="unresolved");assert.throws(()=>validateStrategy(a.map((x,j)=>j===i?{...x,status:"verified"}:x),rows,19));
});
