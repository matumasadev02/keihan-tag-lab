import test from "node:test";
import assert from "node:assert/strict";
import {singleExclusionAlternatives as alternatives} from "../engine/routing/single-exclusion-alternatives.mjs";
const stop=(stationId,t)=>({stationId,platformId:"p",arrival:t,departure:t,canBoard:true,canAlight:true});
const trip=(tripId,stops)=>({tripId,serviceId:"s",stops:stops.map(([id,t])=>stop(id,t))});
const input={horizon:120,stations:["A","B","C"],buffers:{initial:0,walk:0,samePlatform:0,differentPlatform:0},
 trips:[trip("fast",[["A",0],["B",10],["C",20]]),trip("later",[["A",5],["C",30]])],
 walks:[{linkId:"walk",fromStationId:"A",toStationId:"C",duration:40}]};
const q={origin:"A",destination:"C",startTime:0};
test("exclusion produces a distinct slower route; through trip counts once",()=>{
 const r=alternatives(input,q);
 assert.equal(r.baseline.arrivalTime,20);
 assert.deepEqual(r.attempted,[{resource:{type:"trip",id:"fast"},arrivalTime:30}]);
 assert.equal(r.alternatives.length,1);
 assert.equal(r.alternatives[0].route.arrivalTime,30);
 assert.equal(r.alternatives[0].delaySeconds,10);
 assert.equal(r.omitted,0);
});
test("walk exclusion and deadline preserve original feasibility",()=>{
 const g={...input,trips:[trip("later",[["A",5],["C",30]])],walks:[{...input.walks[0],duration:15}]};
 assert.equal(alternatives(g,q).alternatives[0].route.arrivalTime,30);
 const r=alternatives(g,{...q,deadline:20});
 assert.equal(r.baseline.arrivalTime,15);assert.equal(r.attempted[0].arrivalTime,null);assert.deepEqual(r.alternatives,[]);
});
test("deduplicate alternatives caused by different excluded resources",()=>{
 const g={...input,trips:[trip("ab",[["A",0],["B",10]]),trip("bc",[["B",10],["C",20]]),trip("ac",[["A",5],["C",30]])]};
 const r=alternatives(g,q);
 assert.equal(r.baseline.arrivalTime,20);assert.equal(r.attempted.length,2);
 assert.equal(r.alternatives.length,1);assert.equal(r.alternatives[0].excludedBy.length,2);
});
test("unreachable, zero length, cap and invalid start",()=>{
 assert.equal(alternatives(input,{origin:"C",destination:"A",startTime:0}).baseline,null);
 assert.equal(alternatives(input,{...q,destination:"A"}).baseline.arrivalTime,0);
 assert.equal(alternatives(input,q,{maxExclusions:0}).omitted,1);
 assert.throws(()=>alternatives(input,q,{maxExclusions:65}),TypeError);
 assert.throws(()=>alternatives(input,{...q,start:{mode:"off"}}),TypeError);
});
test("deterministic under reordered arrays; baseline input unchanged",()=>{
 const copy=structuredClone(input);
 assert.deepEqual(alternatives(input,q),alternatives({...input,trips:[...input.trips].reverse(),walks:[...input.walks].reverse(),stations:[...input.stations].reverse()},q));
 assert.deepEqual(input,copy);
});

test("walk caps remain binding when a direct walk is excluded",()=>{
 const g={...input,trips:[],walks:[
  {linkId:"direct",fromStationId:"A",toStationId:"C",duration:10},
  {linkId:"ab",fromStationId:"A",toStationId:"B",duration:7},
  {linkId:"bc",fromStationId:"B",toStationId:"C",duration:7}]};
 assert.equal(alternatives(g,q).alternatives[0].route.arrivalTime,14);
 for(const cap of [{maxWalkStreak:1},{maxWalkTotal:12}]){
  const r=alternatives(g,{...q,...cap});
  assert.equal(r.baseline.arrivalTime,10);assert.equal(r.attempted[0].arrivalTime,null);
  assert.deepEqual(r.alternatives,[]);
 }
});
test("equal-arrival alternatives use deterministic action signature order",()=>{
 const g={...input,trips:[],walks:[
  {linkId:"ab",fromStationId:"A",toStationId:"B",duration:5},
  {linkId:"bc",fromStationId:"B",toStationId:"C",duration:5},
  {linkId:"ab2",fromStationId:"A",toStationId:"B",duration:6},
  {linkId:"bc2",fromStationId:"B",toStationId:"C",duration:6}]};
 const r=alternatives(g,q);
 assert.equal(r.alternatives.length,2);
 assert.deepEqual(r.alternatives.map(x=>x.route.arrivalTime),[11,11]);
 const sig=r.alternatives.map(x=>JSON.stringify(x.route.actions));
 assert.deepEqual(sig,[...sig].sort());
 assert.deepEqual(r,alternatives({...g,walks:[...g.walks].reverse()},q));
});
