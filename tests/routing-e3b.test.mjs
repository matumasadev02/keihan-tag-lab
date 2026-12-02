import test from "node:test";
import assert from "node:assert/strict";
import {restrictScenario} from "../experiments/routing-e3b/restrict.mjs";
import {compareScenario} from "../experiments/routing-time-dependent-baseline/compare.mjs";
test("restriction retains absolute time and excludes a forbidden middle segment",()=>{
 const ids=["A","B","C","D"],stops=ids.map((stationId,i)=>({stationId,platformId:"p",arrival:20*i,departure:20*i,canBoard:i<3,canAlight:i>0}));
 const t={tripId:"original",serviceId:"s",stops};
 const scenario={input:{horizon:100,stations:ids,trips:[t],walks:[],buffers:{initial:0,walk:0,samePlatform:0,differentPlatform:0}},manifest:{tripMetadata:[{tripId:"original",directionKey:"d"}],directions:[{key:"d",company:"jr",grade:"rapid",sourceServiceId:null,segments:ids.slice(1).map((b,i)=>({line:"l",fromStationId:ids[i],toStationId:b}))}]}};
 const config={comparisonCases:["R","ALL"],railGroups:[{id:"R",company:"jr",grade:"rapid",line:"l",serviceId:null,stops:["A","B"]},{id:"R",company:"jr",grade:"rapid",line:"l",serviceId:null,stops:["C","D"]}],walkCandidates:[]};
 const r=restrictScenario(scenario,config,"R");
 assert.equal(r.input.trips.length,2);assert.equal(r.input.trips[1].stops[0].departure,40);
 assert.ok(r.provenance.every(x=>x.originalTripId==="original"));
 assert.equal(compareScenario(r.input,0).rows.find(x=>x.origin==="A"&&x.destination==="D").m2,null);
 assert.deepEqual(restrictScenario(scenario,config,"ALL").input.trips,[t]);
});
