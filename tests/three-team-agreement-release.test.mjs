import test from "node:test";
import assert from "node:assert/strict";
import {releasePool} from "../experiments/three-team-agreement-release/pool.mjs";
const x={Q:100,share:3,agreedAt:0,captureTick:10};
test("Eprime sharing stop never changes fixed distribution",()=>{
 const base=releasePool({...x,variant:"Eprime"});assert.deepEqual(base,{kind:"accounted",captor:70,partner:30,consumed:0,agreed:true,released:false});
 for(const sharingStoppedAt of [0,5,10,11])assert.deepEqual(releasePool({...x,variant:"Eprime",sharingStoppedAt}),base);
 assert.equal(releasePool({...x,variant:"Eprime",releaseAt:5}).why,"fixed-obligation");
});
test("F1/F2 consume points, expiry is a separate no-consumption contrast",()=>{
 for(const [variant,captor,consumed] of [["F1",70,30],["F2",50,50],["expiry",100,0]]){const r=releasePool({...x,variant,releaseAt:5});assert.equal(r.captor,captor);assert.equal(r.partner,0);assert.equal(r.consumed,consumed);assert.equal(r.captor+r.partner+r.consumed,x.Q);}
});
test("late consent never retroactively shares; same tick remains unresolved",()=>{
 for(const variant of ["Eprime","F1","F2","expiry"]){
 const late=releasePool({...x,variant,agreedAt:11});assert.equal(late.captor,100);assert.equal(late.partner,0);
 assert.equal(releasePool({...x,variant,agreedAt:10}).why,"consent-capture-boundary");
 if(variant!=="Eprime"){assert.equal(releasePool({...x,variant,releaseAt:10}).why,"release-capture-boundary");assert.equal(releasePool({...x,variant,releaseAt:11}).partner,30);}
 }
 assert.equal(releasePool({...x,variant:"F1",agreedAt:null,releaseAt:5}).why,"release-without-consent");
});
