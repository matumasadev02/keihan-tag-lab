import test from "node:test";
import assert from "node:assert/strict";
import {compareRelease} from "../experiments/three-team-agreement-release/expected.mjs";
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-9);
test("F3 sole releaser vs other captor, no retroactive score loss",()=>{const a=compareRelease({Q:100,pSelf:1,pOther:0,variant:"F3"}),b=compareRelease({Q:100,pSelf:0,pOther:1,variant:"F3"});close(a.after[0],50);close(a.consumed,50);close(b.after[1],70);close(b.consumed,30);close(b.delta[0],-30);});
test("fixed probability sign reversals and conservation",()=>{for(const pSelf of [0,.25,.5,.75,1])for(const pOther of [0,.25,.5,.75,1].filter(x=>x+pSelf<=1))for(const variant of ["Eprime","F1","F2","F3","expiry"]){const r=compareRelease({Q:100,pSelf,pOther,variant});close(r.after[0]+r.after[1]+r.consumed,100*(pSelf+pOther));if(variant.startsWith("F"))assert.ok(r.delta[0]<=1e-9);if(variant==="F3")close(r.relativeDelta,100*(.1*pSelf-.3*pOther));if(variant==="F2")close(r.relativeDelta,10*(pSelf-pOther));}});
test("F2/F3 differ under uncertain captures; Eprime unchanged",()=>{const x={Q:100,pSelf:.5,pOther:.25};close(compareRelease({...x,variant:"F2"}).relativeDelta,2.5);close(compareRelease({...x,variant:"F3"}).relativeDelta,-2.5);close(compareRelease({...x,variant:"Eprime"}).weightedDelta,0);assert.throws(()=>compareRelease({...x,pOther:.75,variant:"F3"}));});
