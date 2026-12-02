import test from "node:test";
import assert from "node:assert/strict";
import {compareScenario} from "../experiments/routing-time-dependent-baseline/compare.mjs";
const input={horizon:100,stations:["B","A","C"],buffers:{initial:0,walk:0,samePlatform:0,differentPlatform:0},trips:[{tripId:"t",serviceId:"s",stops:[{stationId:"A",platformId:"p",arrival:20,departure:20,canBoard:true,canAlight:false},{stationId:"B",platformId:"p",arrival:40,departure:40,canBoard:false,canAlight:true}]}],walks:[]};
test("ordered pairs, finite waiting, directed reachability, denominator and deadline boundary",()=>{
 const r=compareScenario(input,10,[30,31,91]);
 assert.equal(r.totalPairs,6);assert.equal(r.m0.reachable,1);assert.equal(r.m2.reachable,1);
 assert.deepEqual(r.m2.within,{30:1,31:1,91:null});
 const a=r.rows.find(x=>x.origin==="A"&&x.destination==="B");assert.equal(a.m0,20);assert.equal(a.m2,30);assert.equal(a.metrics.waitSeconds,10);
 assert.equal(r.rows.find(x=>x.origin==="B"&&x.destination==="A").m2,null);
 const late=compareScenario(input,21,[30]);assert.equal(late.m0.reachable,1);assert.equal(late.m2.reachable,0);assert.equal(late.m2.p50,null);
 assert.throws(()=>compareScenario(input,101),TypeError);
});

test('deadline array validation',()=>{
 for(const invalid of [null,{},30,'30',[,30],[-1],[1.5]]) assert.throws(()=>compareScenario(input,10,invalid),{name:'TypeError',message:'invalid comparison time'});
});
