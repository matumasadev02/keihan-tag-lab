import test from "node:test";
import assert from "node:assert/strict";
import {compareAccessBatch} from "../experiments/board-station-access/compare-batch.mjs";
import {compareStationAccess} from "../experiments/board-station-access/compare.mjs";
const trip=(tripId,stops)=>({tripId,serviceId:"s",stops:stops.map(([stationId,t])=>({stationId,platformId:"p",arrival:t,departure:t,canBoard:true,canAlight:true}))});
const input=trips=>({horizon:120,stations:["A","B","C"],buffers:{initial:0,walk:0,samePlatform:0,differentPlatform:0},trips,walks:[]});
const strip=({witnessUnchanged,unreachableByMonotonicity,rerunPairs,...x})=>x;
function verify(g){
 const batch=compareAccessBatch(g,["B"],0);
 const row=batch.results[0];
 assert.deepEqual(strip(row),compareStationAccess(g,"B",0));
 assert.equal(row.witnessUnchanged+row.rerunPairs+row.unreachableByMonotonicity,row.comparedPairs);
 return row;
}
test("through riding remains feasible and unreachable reverse is certified",()=>{
 const row=verify(input([trip("through",[["A",0],["B",10],["C",20]])]));
 assert.equal(row.witnessUnchanged,1);assert.equal(row.unreachableByMonotonicity,1);assert.equal(row.rerunPairs,0);
});
test("transfer at locked station reruns and finds slower route",()=>{
 const row=verify(input([trip("ab",[["A",0],["B",10]]),trip("bc",[["B",10],["C",20]]),trip("ac",[["A",5],["C",30]])]));
 assert.equal(row.rerunPairs,1);assert.equal(row.worsened,1);assert.equal(row.maxDelaySeconds,10);
});
test("transfer at locked station can lose reachability",()=>{
 const row=verify(input([trip("ab",[["A",0],["B",10]]),trip("bc",[["B",10],["C",20]])]));
 assert.equal(row.rerunPairs,1);assert.equal(row.lost,1);
});
test("transfer at locked station may retain equal arrival via a different route",()=>{
 const g=input([trip("ab",[["A",0],["B",10]]),trip("bc",[["B",10],["C",20]]),trip("ac",[["A",5],["C",20]])]);
 const row=verify(g);assert.equal(row.unchanged,1);assert.equal(row.worsened,0);
});
test("multiple independent candidate locks and selected origins agree with direct comparisons",()=>{
 const g=input([trip("through",[["A",0],["B",10],["C",20]])]);
 const batch=compareAccessBatch(g,["A","B"],0,["A","C"]);
 for(const row of batch.results)assert.deepEqual(strip(row),compareStationAccess(g,row.stationId,0,["A","C"].filter(x=>x!==row.stationId)));
 assert.throws(()=>compareAccessBatch({...g,walks:[{linkId:"ab",fromStationId:"A",toStationId:"B",duration:5}]},["B"],0),/walking-linked/);
 assert.throws(()=>compareAccessBatch(g,["B","B"],0),/invalid candidates/);
});
