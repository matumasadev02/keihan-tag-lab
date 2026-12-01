import test from "node:test";
import assert from "node:assert/strict";
import { loadGraph, validateGraph } from "../scripts/validate-graph.mjs";

function registerTests(test, assert, actual) {
  const fixture = () => ({
    stations: [
      {id:"jr_a",name:"A",company:"jr",lines:["jr_kyoto"],lat:35,lng:135},
      {id:"jr_b",name:"B",company:"jr",lines:["jr_kyoto"],lat:35,lng:135.001},
      {id:"jr_c",name:"C",company:"jr",lines:["jr_kyoto"],lat:35,lng:135.002},
      {id:"hk_d",name:"D",company:"hankyu",lines:["hk_kyoto"],lat:35,lng:135.003}
    ],
    railEdges: [
      {fromStationId:"jr_a",toStationId:"jr_b",company:"jr",line:"jr_kyoto",grade:"local",travelMinutes:2,headwayMinutes:5},
      {fromStationId:"jr_b",toStationId:"jr_c",company:"jr",line:"jr_kyoto",grade:"local",travelMinutes:2,headwayMinutes:5}
    ],
    walkEdges: [{fromStationId:"jr_c",toStationId:"hk_d",distanceMeters:120,walkMinutes:2}]
  });
  const reject = (name, mutate, pattern) => test(name,()=>{const g=fixture(); mutate(g); assert.throws(()=>validateGraph(g),pattern);});
  test("repository data is valid (no fixed counts)",()=>assert.doesNotThrow(()=>validateGraph(actual)));
  test("minimal linear projection + walk is valid",()=>assert.deepEqual(validateGraph(fixture()),{stations:4,railEdges:2,walkEdges:1,services:1}));
  test("different explicit services on parallel edge, including a single-edge service",()=>{
    const g=fixture(); g.railEdges.push({...g.railEdges[0],serviceId:"short"});
    assert.equal(validateGraph(g).services,2);
  });
  test("main and oto fallback are one service; direction of JSON edges irrelevant",()=>{
    const g={stations:[{id:"kh_a",name:"A",company:"keihan",lines:["kh_main"],lat:35,lng:135},{id:"kh_b",name:"B",company:"keihan",lines:["kh_main","kh_oto"],lat:35,lng:135.001},{id:"kh_c",name:"C",company:"keihan",lines:["kh_oto"],lat:35,lng:135.002}],railEdges:[{fromStationId:"kh_a",toStationId:"kh_b",company:"keihan",line:"kh_main",grade:"express",travelMinutes:2,headwayMinutes:12},{fromStationId:"kh_c",toStationId:"kh_b",company:"keihan",line:"kh_oto",grade:"express",travelMinutes:2,headwayMinutes:12}],walkEdges:[]};
    assert.equal(validateGraph(g).services,1);
  });
  reject("nonarray",g=>g.stations={},/expected array/);
  reject("empty station list",g=>g.stations=[],/empty station/);
  reject("missing field",g=>delete g.stations[0].name,/missing name/);
  reject("unknown field requires a schema change",g=>g.railEdges[0].bidirectional=false,/unknown field/);
  reject("duplicate station",g=>g.stations.push({...g.stations[0]}),/duplicate station id/);
  reject("incorrect prefix",g=>g.stations[0].id="kh_a",/invalid station id/);
  reject("bad company",g=>g.stations[0].company="other",/invalid company/);
  reject("empty lines",g=>g.stations[0].lines=[],/invalid station lines/);
  reject("duplicate lines",g=>g.stations[0].lines.push("jr_kyoto"),/duplicate station lines/);
  reject("wrong-company line",g=>g.stations[0].lines=["hk_kyoto"],/invalid station lines/);
  reject("out-of-range coordinates",g=>g.stations[0].lat=91,/invalid coordinates/);
  reject("non-numeric coordinates",g=>g.stations[0].lng="135",/invalid coordinates/);
  reject("rail unknown endpoint",g=>g.railEdges[0].toStationId="missing",/unknown endpoint/);
  reject("rail self-loop",g=>g.railEdges[0].toStationId="jr_a",/self-loop/);
  reject("rail line mismatch",g=>g.railEdges[0].line="jr_nara",/station company\/line mismatch/);
  reject("invalid grade",g=>g.railEdges[0].grade="invalid",/invalid grade/);
  reject("invalid rail time",g=>g.railEdges[0].travelMinutes=0,/positive integers/);
  reject("fractional headway",g=>g.railEdges[0].headwayMinutes=1.5,/positive integers/);
  reject("empty explicit ID",g=>g.railEdges[0].serviceId=" ",/invalid serviceId/);
  reject("same explicit ID across grades",g=>{g.railEdges[0].serviceId="same";g.railEdges[1].serviceId="same";g.railEdges[1].grade="rapid";},/inconsistent company\/grade/);
  reject("reversed duplicate rail edge",g=>g.railEdges.push({...g.railEdges[0],fromStationId:"jr_b",toStationId:"jr_a"}),/duplicate undirected rail/);
  reject("cycle",g=>g.railEdges.push({...g.railEdges[0],fromStationId:"jr_c",toStationId:"jr_a"}),/cycle/);
  reject("branch",g=>{g.stations.push({...g.stations[0],id:"jr_e"});g.railEdges.push({...g.railEdges[0],fromStationId:"jr_b",toStationId:"jr_e"});},/branching service/);
  reject("disconnected service even if whole graph connected",g=>{g.stations.push({...g.stations[0],id:"jr_e"},{...g.stations[0],id:"jr_f"});g.railEdges.push({...g.railEdges[0],fromStationId:"jr_e",toStationId:"jr_f"});g.walkEdges.push({fromStationId:"jr_a",toStationId:"jr_e",distanceMeters:120,walkMinutes:2});},/disconnected service/);
  reject("walk unknown endpoint",g=>g.walkEdges[0].toStationId="missing",/unknown endpoint/);
  reject("walk self-loop",g=>g.walkEdges[0].toStationId="jr_c",/self-loop/);
  reject("reversed duplicate walk edge",g=>g.walkEdges.push({...g.walkEdges[0],fromStationId:"hk_d",toStationId:"jr_c"}),/duplicate undirected walk/);
  reject("negative walk distance",g=>g.walkEdges[0].distanceMeters=-1,/positive integers/);
  reject("fractional walk time",g=>g.walkEdges[0].walkMinutes=2.5,/positive integers/);
  reject("distance below great-circle even with note",g=>{g.walkEdges[0].distanceMeters=80;g.walkEdges[0].note="approximation";},/great-circle/);
  reject("too slow without note",g=>g.walkEdges[0].walkMinutes=3,/walk speed/);
  reject("too fast without note",g=>g.walkEdges[0].walkMinutes=1,/walk speed/);
  reject("blank note",g=>g.walkEdges[0].note=" ",/nonblank string/);
  test("documented speed exception and boundary speeds",()=>{
    const g=fixture(); g.walkEdges[0].walkMinutes=3;g.walkEdges[0].note="station transfer";validateGraph(g);
    g.walkEdges[0].distanceMeters=150;delete g.walkEdges[0].note;validateGraph(g);
    g.walkEdges[0].distanceMeters=300;validateGraph(g);
  });
  reject("whole graph disconnected",g=>g.walkEdges=[],/whole graph: disconnected/);
}

registerTests(test, assert, loadGraph());
