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
 assert.throws(()=>cases(1));assert.throws(()=>cases(2,20));
 assert.throws(()=>validateSaved(r.slice(1),0));
 assert.throws(()=>validateSaved([r[1],...r.slice(1)],0));
 assert.throws(()=>validateSaved([{...r[0],status:"unresolved"},...r.slice(1)],0));
 assert.throws(()=>validateSaved([{...r[0],forward:{...r[0].forward,missionSuccess:r[0].forward.missionAttempts+1}},...r.slice(1)],0));
});

test("B16 bonus sensitivity: 48 matched cases and independently enumerated reachability counts",()=>{
 const rows16=b=>read("../experiments/three-team-agreement-bonus/B16-bonus"+b+".json");
 const all=bonuses.flatMap(rows16);assert.equal(all.length,48);assert.equal(new Set(all.map(key)).size,48);
 for(const b of bonuses)validateSaved(rows16(b),b,{B:16});
 assert.equal(all.reduce((s,x)=>s+x.states,0),185178);
 assert.equal(all.reduce((s,x)=>s+x.mixedStates,0),64);
 const old=["B16-M0","B16-M1","B16-M2-low","B16-M2-high"].flatMap(n=>read("../experiments/three-team-agreement-strategy/"+n+".json"));
 for(const b of bonuses)for(const r of rows16(b))assert.ok(old.some(z=>key(z)===key({...r,bonus:1})));
 const f=rows16(2).find(x=>x.model==="M2"&&x.share===5&&x.selection==="wait").forward;
 compare(f.strictWaitProbability,.12243934653022076);compare(f.missionAttempts,.6625392050905662);
 assert.equal(rows16(0).filter(x=>x.forward.strictWaitProbability>0).length,6);
 assert.equal(rows16(2).filter(x=>x.forward.strictWaitProbability>0).length,12);
 assert.throws(()=>validateSaved(rows16(0),0));
 assert.throws(()=>validateSaved(rows(0),0,{B:16}));
});

test("B19 bonus sensitivity: 48 matched cases and enumerated reachability counts",()=>{
 const rows19=b=>read("../experiments/three-team-agreement-bonus/B19-bonus"+b+".json");
 const all=bonuses.flatMap(rows19);assert.equal(all.length,48);assert.equal(new Set(all.map(key)).size,48);
 for(const b of bonuses)validateSaved(rows19(b),b,{B:19});
 assert.equal(all.reduce((s,x)=>s+x.states,0),422760);
 assert.equal(all.reduce((s,x)=>s+x.mixedStates,0),526);
 const old=["B19-M0-zero","B19-M0-twenty","B19-M0-thirty","B19-M0-fifty","B19-M1","B19-M2-low","B19-M2-high"].flatMap(n=>read("../experiments/three-team-agreement-strategy/"+n+".json"));
 for(const b of bonuses)for(const r of rows19(b))assert.ok(old.some(z=>key(z)===key({...r,bonus:1})));
 const pick=(b,m,s)=>rows19(b).find(x=>x.model===m&&x.share===s&&x.selection==="wait").forward;
 compare(pick(0,"M2",5).strictWaitProbability,.13622045516967773);
 compare(pick(2,"M2",5).strictWaitProbability,.09600475430488586);
 compare(pick(2,"M0",0).strictWaitProbability,.005842924118041992);
 assert.equal(rows19(0).filter(x=>x.forward.strictWaitProbability>0).length,10);
 assert.equal(rows19(2).filter(x=>x.forward.strictWaitProbability>0).length,18);
 assert.equal(rows19(0).filter(x=>x.forward.strictDelayProbability>0).length,14);
 assert.equal(rows19(2).filter(x=>x.forward.strictDelayProbability>0).length,18);
 assert.throws(()=>validateSaved(rows19(0),0,{B:16}));
 assert.throws(()=>validateSaved(rows(0),0,{B:19}));
});
