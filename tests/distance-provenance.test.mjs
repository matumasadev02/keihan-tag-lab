import test from "node:test";
import assert from "node:assert/strict";
import {loadGraph} from "../scripts/validate-graph.mjs";
import {loadDistanceProvenance,deriveDistanceProvenance} from "../scripts/distance-provenance.mjs";
const graph=loadGraph(),manifest=loadDistanceProvenance();
test("distance and provenance cover all current graph records",()=>{const d=deriveDistanceProvenance(graph,manifest);assert.equal(d.rail.length,graph.railEdges.length);assert.equal(d.walk.length,graph.walkEdges.length);assert.equal(d.stations.length,graph.stations.length);});
test("parallel services share operating distance by route endpoints",()=>{const d=deriveDistanceProvenance(graph,manifest),seen=new Map();for(const e of d.rail){const key=JSON.stringify([e.line,...[e.fromStationId,e.toStationId].sort()]);if(seen.has(key))assert.equal(e.operatingDistanceMeters,seen.get(key));seen.set(key,e.operatingDistanceMeters);}});
test("direction-independent and additive on a line",()=>{const m=manifest.lines.hk_kyoto.chainageMeters;assert.equal(Math.abs(m.hk_osaka_umeda-m.hk_kyoto_kawaramachi),Math.abs(m.hk_osaka_umeda-m.hk_takatsukishi)+Math.abs(m.hk_takatsukishi-m.hk_kyoto_kawaramachi));const d=deriveDistanceProvenance(graph,manifest);const e=d.rail.find(e=>e.line==="kh_main"&&e.fromStationId==="kh_yodoyabashi"&&e.toStationId==="kh_kitahama");assert.equal(e.operatingDistanceMeters,500);assert.equal(e.sourceKind,"operator");});
test("missing station chainage rejected",()=>{const m=structuredClone(manifest);delete m.lines.kh_main.chainageMeters.kh_kitahama;assert.throws(()=>deriveDistanceProvenance(graph,m),/station coverage mismatch/);});
test("unknown distance source rejected",()=>{const m=structuredClone(manifest);m.lines.kh_main.sourceId="missing";assert.throws(()=>deriveDistanceProvenance(graph,m),/unknown source/);});
test("negative chainage rejected",()=>{const m=structuredClone(manifest);m.lines.kh_main.chainageMeters.kh_kitahama=-100;assert.throws(()=>deriveDistanceProvenance(graph,m),/invalid chainage/);});
test("stale rail override rejected",()=>{const m=structuredClone(manifest);m.fieldProvenance.railTimes.overrides.push({match:{line:"missing"}});assert.throws(()=>deriveDistanceProvenance(graph,m),/stale rail provenance/);});
test("stale walk override rejected",()=>{const m=structuredClone(manifest);m.fieldProvenance.walk.overrides.push({fromStationId:"kh_kitahama",toStationId:"kh_temmabashi"});assert.throws(()=>deriveDistanceProvenance(graph,m),/stale walk provenance/);});

test("same-line chainage reversal rejected despite valid distinct values",()=>{
 const m=structuredClone(manifest), c=m.lines.jr_loop_north.chainageMeters;
 [c.jr_osaka,c.jr_tenma]=[c.jr_tenma,c.jr_osaka];
 assert.throws(()=>deriveDistanceProvenance(graph,m),/non-monotonic service chainage/);
});
test("chainage check invariant to edge order and direction",()=>{
 const g={...graph,railEdges:[...graph.railEdges].reverse().map(e=>({...e,fromStationId:e.toStationId,toStationId:e.fromStationId}))};
 assert.equal(deriveDistanceProvenance(g,manifest).rail.length,graph.railEdges.length);
});
test("missing repository source rejected",()=>{
 const m=structuredClone(manifest);
 m.sources.legacy.path="research/__nonexistent_distance_source__.md";
 assert.throws(()=>deriveDistanceProvenance(graph,m),/missing or invalid repository source legacy/);
});
test("repository source must be a regular file under repository root",()=>{
 for(const path of ["research","../outside.md","/etc/passwd","research/../README.md","research\\file.md","./README.md","C:/Windows/file.txt"]){
  const m=structuredClone(manifest);m.sources.legacy.path=path;
  assert.throws(()=>deriveDistanceProvenance(graph,m),/missing or invalid repository source legacy/,path);
 }
});

test("Keihan published representative intervals retain weekday and holiday evidence separately",()=>{
 const result=deriveDistanceProvenance(graph,manifest);
 const source=manifest.sources.keihan_timetable_202608;
 assert.equal(source.kind,"operator");
 const seen=new Set();
 for(const [i,e] of graph.railEdges.entries()){
  if(e.company!=="keihan")continue;
  const p=result.rail[i].provenance,h=p.headwayMinutes;
  assert.equal(h.status,"operator_published_representative_interval");
  assert.ok(h.sourceIds.includes("keihan_timetable_202608"));
  assert.equal(h.revisionDate,"2026-08-22");
  assert.deepEqual(h.weekday,{validFrom:"2026-08-24",referenceHours:[10,15]});
  assert.deepEqual(h.weekendHoliday,{validFrom:"2026-08-22",referenceHours:[11,15]});
  assert.equal(p.validFrom,h.weekday.validFrom);
  assert.equal(p.direction,"symmetric_model");
  assert.ok(!p.travelMinutes.sourceIds.includes("keihan_timetable_202608"));
  const key=e.serviceId??(e.line==="kh_uji"?"uji":e.grade);
  const expected=new Map([["express",12],["semi_express",24],["kh_rapid_express_hirakatashi",24],["kh_local_nakanoshima_demachiyanagi",24],["kh_local_nakanoshima_kayashima",24],["uji",12]]);
  assert.ok(expected.has(key),key);
  assert.equal(e.headwayMinutes,expected.get(key),key);
  seen.add(key);
 }
 assert.equal(seen.size,6);
});

test("Hankyu line mileage uses dated operator evidence without altering chainage",()=>{
 const source=manifest.sources.hankyu_operator_km_2023;
 assert.equal(source.kind,"operator");
 const expected={hk_kyoto:[0,2400,6600,15300,17200,23000,28100,30100,34100,40400,45700,46800,47700],hk_senri:[0,3500,6000,10200,13600],hk_arashiyama:[0,4100]};
 for(const [line,values] of Object.entries(expected)){
  assert.equal(manifest.lines[line].sourceId,"hankyu_operator_km_2023");
  assert.deepEqual(Object.values(manifest.lines[line].chainageMeters).sort((a,b)=>a-b),values);
 }
 const d=deriveDistanceProvenance(graph,manifest);
 for(const e of d.rail)if(e.company==="hankyu")assert.equal(e.sourceKind,"operator");
 for(const e of d.rail)if(e.company==="jr")assert.equal(e.sourceKind,"secondary");
});
