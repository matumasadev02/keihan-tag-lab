import test from "node:test";
import assert from "node:assert/strict";
import {refineKnownStops,compareRefined} from "../experiments/physical-stop-refinement/refine.mjs";
const stop=(stationId,t)=>({stationId,arrival:t,departure:t,platformId:"p",canBoard:true,canAlight:true});
const input={horizon:100,stations:["A","B","C"],trips:[{tripId:"t1",serviceId:"s1",stops:[stop("A",0),stop("B",40)]},{tripId:"t2",serviceId:"s2",stops:[stop("C",15),stop("B",45)]}],walks:[],buffers:{initial:0,walk:0,samePlatform:0,differentPlatform:0}};
const hankyu={boardStationByPhysicalStop:{X:"A",Y:"B",Z:"C"}};
const scenario={manifest:{directions:[{key:"a",physicalStops:["X","H","Y"]},{key:"b",physicalStops:["Z","H","Y"]}],tripMetadata:[{tripId:"t1",directionKey:"a"},{tripId:"t2",directionKey:"b"}]}};
const q={input,provenance:[{tripId:"t1",originalTripId:"t1"},{tripId:"t2",originalTripId:"t2"}]};
test("refinement preserves original events, times, and input",()=>{
 const snapshot=structuredClone(input),closed=refineKnownStops(scenario,q,hankyu);
 assert.deepEqual(input,snapshot);assert.deepEqual(closed.hiddenIds,["physical_hk_h"]);
 assert.equal(closed.insertedEvents,2);assert.equal(closed.refinedTrips,2);
 for(let i=0;i<2;i++)assert.deepEqual(closed.input.trips[i].stops.filter(s=>s.stationId!=="physical_hk_h"),input.trips[i].stops);
 assert.equal(closed.input.trips[0].stops[1].arrival,20);
 assert.equal(closed.input.trips[0].stops[1].canBoard,false);
});
test("opening hidden stops can create a transfer without changing original OD endpoints",()=>{
 const g={...input,trips:[input.trips[0],{tripId:"t2",serviceId:"s2",stops:[stop("B",10),stop("C",50)]}]};
 const s={manifest:{...scenario.manifest,directions:[scenario.manifest.directions[0],{key:"b",physicalStops:["Y","H","Z"]}]}};
 const z={...q,input:g},closed=refineKnownStops(s,z,hankyu),open=refineKnownStops(s,z,hankyu,true);
 const x=compareRefined(g,closed.input,open.input,0,["A"]);
 assert.equal(x.closedUnchanged,2);assert.equal(x.openGained,1);
 assert.deepEqual(x.changes,[{origin:"A",destination:"C",elapsedSeconds:[null,null,50]}]);
});
test("reject missing provenance and insufficient interval",()=>{
 assert.throws(()=>refineKnownStops(scenario,{...q,provenance:[]},hankyu),/missing trip provenance/);
 const g={...input,trips:[{...input.trips[0],stops:[stop("A",0),stop("B",1)]},input.trips[1]]};
 assert.throws(()=>refineKnownStops(scenario,{...q,input:g},hankyu),/insufficient/);
});
