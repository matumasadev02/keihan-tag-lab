import test from "node:test";
import assert from "node:assert/strict";
import {distanceMeters,lineMidpoint,compareMappedStations} from "../experiments/station-coordinate-audit/geometry.mjs";
test("length-weighted midpoint, not vertex mean",()=>{
 const m=lineMidpoint([[0,0],[.001,0],[.004,0]]);
 assert.ok(Math.abs(m.point[0]-.002)<1e-10);assert.ok(Math.abs(m.point[1])<1e-10);
 assert.ok(Math.abs(m.lengthMeters-distanceMeters([0,0],[.004,0]))<1e-6);
});
test("spherical midpoint handles antimeridian and duplicate vertices",()=>{
 const m=lineMidpoint([[179,0],[179,0],[-179,0]]);
 assert.ok(Math.abs(Math.abs(m.point[0])-180)<1e-8);
 assert.throws(()=>lineMidpoint([[0,0],[0,0]]),/zero-length/);
 assert.throws(()=>lineMidpoint([[181,0],[0,0]]),/invalid/);
});
test("exact operator/name/line/code required; multiple shapes kept",()=>{
 const p={N02_005c:"1",N02_005:"駅",N02_004:"事業者",N02_003:"路線",N02_005g:"g"};
 const f=(props,coords)=>({type:"Feature",properties:props,geometry:{type:"LineString",coordinates:coords}});
 const fc={type:"FeatureCollection",features:[f(p,[[135,35],[135.002,35]]),f(p,[[135,35.001],[135.002,35.001]]),f({...p,N02_004:"別事業者"},[[135,35],[135.002,35]])]};
 const mapping={stationId:"x",stationCode:"1",name:"駅",company:"事業者",line:"路線"};
 const rows=compareMappedStations(fc,[{id:"x",lat:35,lng:135}], [mapping,{...mapping,stationCode:"2"}]);
 assert.equal(rows.length,3);assert.equal(rows[0].shapeCount,2);assert.equal(rows[1].shapeIndex,1);assert.equal(rows[2].status,"unmatched");
 assert.throws(()=>compareMappedStations(fc,[{id:"x",lat:35,lng:135}],[mapping,mapping]),/duplicate/);
});
