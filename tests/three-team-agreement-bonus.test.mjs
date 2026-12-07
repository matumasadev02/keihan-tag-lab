import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {compare,key} from "../experiments/three-team-agreement-hazard/grid.mjs";
import {bonuses,cases,validateSaved} from "../experiments/three-team-agreement-bonus/grid.mjs";
const read=p=>JSON.parse(readFileSync(new URL(p,import.meta.url),"utf8")).rows;
const rows=b=>read("../experiments/three-team-agreement-bonus/B13-bonus"+b+".json");
test("B13 bonus sensitivity: 48 matched cases and reachability counts",()=>{
 const all=bonuses.flatMap(rows);assert.equal(all.length,48);assert.equal(new Set(all.map(key)).size,48);
 for(const b of bonuses)validateSaved(rows(b),b);
 assert.equal(all.reduce((s,x)=>s+x.states,0),16782);
 const old=read("../experiments/three-team-agreement-strategy/B13.json");
 for(const r of rows(2)){const x=old.find(z=>key(z)===key({...r,bonus:1}));assert.ok(x);for(const k of ["states","terminalStates","edges"])compare(r[k],x[k]);}
 const f=rows(2).find(x=>x.model==="M2"&&x.share===3&&x.selection==="wait").forward;
 compare(f.strictWaitProbability,.03563944498697917);compare(f.missionAttempts,.4679354031880696);
 assert.equal(rows(0).filter(x=>x.forward.strictWaitProbability>0).length,2);
 assert.equal(rows(2).filter(x=>x.forward.strictWaitProbability>0).length,5);
});
test("bonus grid rejects missing, duplicate, unresolved, invalid configuration",()=>{
 const r=rows(0);
 assert.throws(()=>cases(1));assert.throws(()=>cases(2,16));
 assert.throws(()=>validateSaved(r.slice(1),0));
 assert.throws(()=>validateSaved([r[1],...r.slice(1)],0));
 assert.throws(()=>validateSaved([{...r[0],status:"unresolved"},...r.slice(1)],0));
 assert.throws(()=>validateSaved([{...r[0],forward:{...r[0].forward,missionSuccess:r[0].forward.missionAttempts+1}},...r.slice(1)],0));
});
