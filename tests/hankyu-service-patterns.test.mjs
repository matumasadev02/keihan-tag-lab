import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {loadGraph,validateGraph} from "../scripts/validate-graph.mjs";
const manifest=JSON.parse(readFileSync(new URL("../data/keihan-3way/hankyu-service-patterns.json",import.meta.url),"utf8"));
function checkPatterns(m,rail,stations){
 const require=(ok,msg)=>{if(!ok)throw Error(msg);};const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 const stationMap=new Map(stations.map(s=>[s.id,s]));
 const mapped=Object.values(m.boardStationByPhysicalStop);
 require(mapped.every(id=>stationMap.has(id)&&stationMap.get(id).company==="hankyu"),"unknown or non-Hankyu mapped station");
 require(new Set(mapped).size===mapped.length,"duplicate board mapping");
 require(m.patterns.length>0,"empty pattern manifest");
 const ids=new Set(),projectedEdges=[];
 for(const p of m.patterns){
  require(!ids.has(p.serviceId),"duplicate service ID");ids.add(p.serviceId);
  require(p.sourceIds.every(id=>Object.hasOwn(m.sources,id))&&p.sourceIds.length>0,"missing source");
  require(p.directions.length===2,"expected two directions");
  const [f,r]=p.directions;
  require(f.directionId==="outbound"&&r.directionId==="inbound","direction ID mismatch");
  require(f.boardStops.length>=2,"pattern needs at least two board stops");
  require(eq(r.physicalStops,[...f.physicalStops].reverse()),"reverse physical stop order");
  require(eq(r.boardStops,[...f.boardStops].reverse()),"reverse board stop order");
  for(const dir of p.directions){
   require(new Set(dir.physicalStops).size===dir.physicalStops.length,"duplicate physical stop");
   require(eq(dir.boardStops,dir.physicalStops.filter(s=>Object.hasOwn(m.boardStationByPhysicalStop,s)).map(s=>m.boardStationByPhysicalStop[s])),"projection mismatch");
  }
  require(p.projectedTravelMinutes.length===f.boardStops.length-1,"travel times length");
  require(p.projectedTravelMinutes.every(x=>Number.isSafeInteger(x)&&x>0)&&Number.isSafeInteger(p.headwayMinutes)&&p.headwayMinutes>0,"invalid times");
  for(let i=1;i<f.boardStops.length;i++){
   const a=f.boardStops[i-1],b=f.boardStops[i];
   require(stationMap.has(a)&&stationMap.has(b),"missing board station");
   const match=rail.filter(e=>e.company==="hankyu"&&e.serviceId===p.serviceId&&e.fromStationId===a&&e.toStationId===b);
   require(match.length===1,"missing/duplicate projected edge");
   const e=match[0];
   require(e.grade===p.grade&&e.travelMinutes===p.projectedTravelMinutes[i-1]&&e.headwayMinutes===p.headwayMinutes,"pattern metadata mismatch");
   require(stationMap.get(a).lines.includes(e.line)&&stationMap.get(b).lines.includes(e.line),"line mismatch");
   projectedEdges.push(e);
  }
 }
 const scope=rail.filter(e=>e.company==="hankyu"&&["hk_kyoto","hk_senri"].includes(e.line));
 require(new Set(projectedEdges).size===projectedEdges.length,"duplicate projected edge reference");
 require(scope.length===projectedEdges.length&&scope.every(e=>projectedEdges.includes(e)),"unmapped scoped edge");
 return {patterns:m.patterns.length,edges:projectedEdges.length};
}
const graph=loadGraph();
const scope=graph.railEdges.filter(e=>e.company==="hankyu"&&["hk_kyoto","hk_senri"].includes(e.line));
test("Hankyu pattern projection matches scoped edges",()=>{
 assert.doesNotThrow(()=>validateGraph(graph));
 // Compare to the independently counted actual scoped records/IDs, not frozen baseline counts.
 assert.deepEqual(checkPatterns(manifest,graph.railEdges,graph.stations),{
  patterns:new Set(scope.map(e=>e.serviceId)).size,
  edges:scope.length
 });
});
test("missing edge rejected",()=>assert.throws(()=>checkPatterns(manifest,graph.railEdges.filter(e=>e!==scope[0]),graph.stations),/missing\/duplicate/));
test("reverse order mismatch rejected",()=>{const m=structuredClone(manifest);m.patterns[0].directions[1].physicalStops.reverse();assert.throws(()=>checkPatterns(m,graph.railEdges,graph.stations),/reverse physical/);});
test("wrong headway rejected",()=>{const m=structuredClone(manifest);m.patterns[0].headwayMinutes+=1;assert.throws(()=>checkPatterns(m,graph.railEdges,graph.stations),/metadata mismatch/);});
test("unmapped scoped edge rejected",()=>{const edge=scope[0];assert.throws(()=>checkPatterns(manifest,[...graph.railEdges,{...edge,serviceId:"extra"}],graph.stations),/unmapped scoped/);});
test("unused mapping to missing station rejected",()=>{const m=structuredClone(manifest);m.boardStationByPhysicalStop.UNUSED="hk_missing";assert.throws(()=>checkPatterns(m,graph.railEdges,graph.stations),/unknown or non-Hankyu mapped station/);});
test("unused mapping to another company rejected",()=>{const m=structuredClone(manifest);m.boardStationByPhysicalStop.UNUSED=graph.stations.find(s=>s.company!=="hankyu").id;assert.throws(()=>checkPatterns(m,graph.railEdges,graph.stations),/unknown or non-Hankyu mapped station/);});
test("duplicate board mapping rejected",()=>{const m=structuredClone(manifest);m.boardStationByPhysicalStop.UNUSED=Object.values(m.boardStationByPhysicalStop)[0];assert.throws(()=>checkPatterns(m,graph.railEdges,graph.stations),/duplicate board mapping/);});
test("direction IDs rejected when inconsistent",()=>{const m=structuredClone(manifest);m.patterns[0].directions[1].directionId="outbound";assert.throws(()=>checkPatterns(m,graph.railEdges,graph.stations),/direction ID mismatch/);});
