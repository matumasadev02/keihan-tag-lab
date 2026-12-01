import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, copyFileSync, writeFileSync, symlinkSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";
import { loadGraph, validateGraph } from "../scripts/validate-graph.mjs";

function registerTests(test, assert, actual) {
  const fixture = () => ({
    stations: [
      {id:"jr_a",name:"A",company:"jr",lines:["jr_kyoto"],lat:35,lng:135},
      {id:"jr_b",name:"B",company:"jr",lines:["jr_kyoto"],lat:35,lng:135.001},
      {id:"jr_c",name:"C",company:"jr",lines:["jr_kyoto"],lat:35,lng:135.002},
      {id:"hk_d",name:"D",company:"hankyu",lines:["hk_kyoto"],lat:35,lng:135.003},
      {id:"hk_e",name:"E",company:"hankyu",lines:["hk_kyoto"],lat:35,lng:135.004}
    ],
    railEdges: [
      {fromStationId:"jr_a",toStationId:"jr_b",company:"jr",line:"jr_kyoto",grade:"local",travelMinutes:2,headwayMinutes:5},
      {fromStationId:"jr_b",toStationId:"jr_c",company:"jr",line:"jr_kyoto",grade:"local",travelMinutes:2,headwayMinutes:5},
      {fromStationId:"hk_d",toStationId:"hk_e",company:"hankyu",line:"hk_kyoto",grade:"local",travelMinutes:2,headwayMinutes:5}
    ],
    walkEdges: [{fromStationId:"jr_c",toStationId:"hk_d",distanceMeters:120,walkMinutes:2}]
  });
  const reject = (name, mutate, pattern) => test(name,()=>{const g=fixture(); mutate(g); assert.throws(()=>validateGraph(g),pattern);});
  test("repository data is valid (no fixed counts)",()=>assert.doesNotThrow(()=>validateGraph(actual)));
  test("minimal linear projection + walk is valid",()=>assert.deepEqual(validateGraph(fixture()),{stations:5,railEdges:3,walkEdges:1,services:2}));
  test("different explicit services on parallel edge, including a single-edge service",()=>{
    const g=fixture(); g.railEdges[0].serviceId="long"; g.railEdges[1].serviceId="long";
    g.railEdges.push({...g.railEdges[0],serviceId:"short"});
    assert.equal(validateGraph(g).services,3);
  });
  test("main and oto fallback are one service; direction of JSON edges irrelevant",()=>{
    const g={stations:[{id:"kh_a",name:"A",company:"keihan",lines:["kh_main"],lat:35,lng:135},{id:"kh_b",name:"B",company:"keihan",lines:["kh_main","kh_oto"],lat:35,lng:135.001},{id:"kh_c",name:"C",company:"keihan",lines:["kh_oto"],lat:35,lng:135.002}],railEdges:[{fromStationId:"kh_a",toStationId:"kh_b",company:"keihan",line:"kh_main",grade:"express",travelMinutes:2,headwayMinutes:12},{fromStationId:"kh_c",toStationId:"kh_b",company:"keihan",line:"kh_oto",grade:"express",travelMinutes:2,headwayMinutes:12}],walkEdges:[]};
    assert.equal(validateGraph(g).services,1);
    g.railEdges[0].serviceId="through"; g.railEdges[1].serviceId="through";
    assert.equal(validateGraph(g).services,1);
    delete g.railEdges[1].serviceId;
    assert.throws(()=>validateGraph(g),/mixed explicit and fallback/);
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
  reject("trailing whitespace in service ID",g=>g.railEdges[0].serviceId="long ",/invalid serviceId/);
  reject("leading whitespace in service ID",g=>g.railEdges[0].serviceId=" long",/invalid serviceId/);
  reject("null service ID",g=>g.railEdges[0].serviceId=null,/invalid serviceId/);
  reject("mixed explicit and fallback in same group",g=>g.railEdges[0].serviceId="long",/mixed explicit and fallback/);
  reject("same explicit ID across companies",g=>{g.railEdges.forEach(e=>e.serviceId="same");},/inconsistent company\/grade/);
  reject("same explicit ID across grades",g=>{g.railEdges[0].serviceId="same";g.railEdges[1].serviceId="same";g.railEdges[1].grade="rapid";},/inconsistent company\/grade/);
  reject("reversed duplicate rail edge",g=>g.railEdges.push({...g.railEdges[0],fromStationId:"jr_b",toStationId:"jr_a"}),/duplicate undirected rail/);
  reject("cycle",g=>g.railEdges.push({...g.railEdges[0],fromStationId:"jr_c",toStationId:"jr_a"}),/cycle/);
  reject("branch",g=>{g.stations.push({...g.stations[0],id:"jr_e"});g.railEdges.push({...g.railEdges[0],fromStationId:"jr_b",toStationId:"jr_e"});},/branching service/);
  reject("disconnected service even if whole graph connected",g=>{g.stations.push({...g.stations[0],id:"jr_e"},{...g.stations[0],id:"jr_f"});g.railEdges.push({...g.railEdges[0],fromStationId:"jr_e",toStationId:"jr_f"});g.walkEdges.push({fromStationId:"jr_a",toStationId:"jr_e",distanceMeters:120,walkMinutes:2});},/disconnected service/);
  reject("no rail edges",g=>g.railEdges=[],/empty rail edge list/);
  reject("walk-only terminal after removing its rail edge",g=>{g.railEdges.splice(1,1);},/station jr_c: no rail edge/);
  reject("declared line without rail incidence",g=>g.stations[0].lines.push("jr_nara"),/no rail edge for declared line jr_nara/);
  reject("walk unknown endpoint",g=>g.walkEdges[0].toStationId="missing",/unknown endpoint/);
  reject("walk self-loop",g=>g.walkEdges[0].toStationId="jr_c",/self-loop/);
  reject("reversed duplicate walk edge",g=>g.walkEdges.push({...g.walkEdges[0],fromStationId:"hk_d",toStationId:"jr_c"}),/duplicate undirected walk/);
  reject("negative walk distance",g=>g.walkEdges[0].distanceMeters=-1,/positive integers/);
  reject("fractional walk time",g=>g.walkEdges[0].walkMinutes=2.5,/positive integers/);
  reject("distance below great-circle even with note",g=>{g.walkEdges[0].distanceMeters=80;g.walkEdges[0].note="approximation";},/great-circle/);
  reject("too slow without note",g=>g.walkEdges[0].walkMinutes=3,/walk speed/);
  reject("too fast without note",g=>g.walkEdges[0].walkMinutes=1,/walk speed/);
  reject("blank note",g=>g.walkEdges[0].note=" ",/nonblank string/);
  reject("null note",g=>g.walkEdges[0].note=null,/nonblank string/);
  test("documented speed exception and boundary speeds",()=>{
    const g=fixture(); g.walkEdges[0].walkMinutes=3;g.walkEdges[0].note="station transfer";validateGraph(g);
    g.walkEdges[0].distanceMeters=150;delete g.walkEdges[0].note;validateGraph(g);
    g.walkEdges[0].distanceMeters=300;validateGraph(g);
  });
  reject("whole graph disconnected",g=>g.walkEdges=[],/whole graph: disconnected/);
}

registerTests(test, assert, loadGraph());

function withCliFixture(run) {
  const root = mkdtempSync(join(tmpdir(),"graph-validation-"));
  try {
    const scripts = join(root,"scripts"), data = join(root,"data","keihan-3way");
    mkdirSync(scripts,{recursive:true}); mkdirSync(data,{recursive:true});
    const cli = join(scripts,"validate-graph.mjs");
    copyFileSync(new URL("../scripts/validate-graph.mjs",import.meta.url),cli);
    for (const name of ["stations.json","rail-edges.json","walk-edges.json"]) {
      copyFileSync(new URL("../data/keihan-3way/"+name,import.meta.url),join(data,name));
    }
    run({root,cli,data});
  } finally { rmSync(root,{recursive:true,force:true}); }
}
const runCli = path => spawnSync(process.execPath,[path],{encoding:"utf8",timeout:10000});
test("CLI returns 0 and actually validates valid data",()=>withCliFixture(({cli})=>{
  const result=runCli(cli);
  assert.ifError(result.error); assert.equal(result.status,0,result.stderr);
  assert.match(result.stdout,/Graph valid:/);
}));
test("CLI returns 1 on invalid structure",()=>withCliFixture(({cli,data})=>{
  writeFileSync(join(data,"rail-edges.json"),"[]");
  const result=runCli(cli);
  assert.ifError(result.error); assert.equal(result.status,1,result.stderr);
  assert.match(result.stderr,/empty rail edge list/);
}));
test("JSON parse error identifies the file",()=>withCliFixture(({cli,data})=>{
  writeFileSync(join(data,"walk-edges.json"),"{");
  const directory=pathToFileURL(data+"/");
  assert.throws(()=>loadGraph(directory),/walk-edges\.json:/);
  const result=runCli(cli);
  assert.ifError(result.error); assert.equal(result.status,1,result.stderr);
  assert.match(result.stderr,/walk-edges\.json:/);
}));
test("symlink CLI runs on both valid and invalid data",context=>withCliFixture(({root,cli,data})=>{
  const link=join(root,"linked-validator.mjs");
  try { symlinkSync(cli,link,"file"); }
  catch (error) {
    if (process.platform==="win32" && ["EPERM","EACCES"].includes(error.code)) {
      context.skip("Windows account lacks symlink permission"); return;
    }
    throw error;
  }
  const good=runCli(link);
  assert.ifError(good.error); assert.equal(good.status,0,good.stderr);
  assert.match(good.stdout,/Graph valid:/);
  writeFileSync(join(data,"rail-edges.json"),"[]");
  const bad=runCli(link);
  assert.ifError(bad.error); assert.equal(bad.status,1,bad.stderr);
  assert.match(bad.stderr,/empty rail edge list/);
}));
