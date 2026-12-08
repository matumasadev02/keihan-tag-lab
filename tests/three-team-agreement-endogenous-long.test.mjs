import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {validateLong} from "../experiments/three-team-agreement-endogenous/long-grid.mjs";
const read=p=>JSON.parse(readFileSync(new URL(p,import.meta.url),"utf8")).rows;
test("B16 strategy grid retains all preflight stops",()=>{const a=read("../experiments/three-team-agreement-endogenous/B16.json"),g=read("../experiments/three-team-agreement-endogenous/B16-reach.json"),b=read("../experiments/three-team-agreement-strategy/B16-M1.json");validateLong(a,g,b);assert.equal(a.filter(x=>x.status==="verified").length,8);assert.equal(a.filter(x=>x.status==="unresolved").length,16);assert.throws(()=>validateLong(a.slice(1),g,b));const i=a.findIndex(x=>x.status==="unresolved");assert.throws(()=>validateLong(a.map((x,j)=>j===i?{...x,status:"verified"}:x),g,b));});
