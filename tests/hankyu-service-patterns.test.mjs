import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {loadGraph,validateGraph} from "../scripts/validate-graph.mjs";
const manifest=JSON.parse(readFileSync(new URL("../data/keihan-3way/hankyu-service-patterns.json",import.meta.url),"utf8"));
function checkPatterns(m,rail,stations){
 const require=(ok,msg)=>{if(!ok)throw Error(msg);};const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 const stationMap=new Map(stations.map(s=>[s.id,s]));
 const ids=new Set(),projectedEdges=[];
 for(const p of m.patterns){
  require(!ids.has(p.serviceId),"duplicate service ID");ids.add(p.serviceId);
  require(p.sourceIds.every(id=>Object.hasOwn(m.sources,id))&&p.sourceIds.length>0,"missing source");
  require(p.directions.length===2,"expected two directions");
  const [f,r]=p.directions;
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
 require(scope.length===projectedEdges.length&&scope.every(e=>projectedEdges.includes(e)),"unmapped scoped edge");
 return {patterns:m.patterns.length,edges:projectedEdges.length};
}
const graph=loadGraph();
test("Hankyu pattern projection matches scoped edges",()=>{assert.doesNotThrow(()=>validateGraph(graph));checkPatterns(manifest,graph.railEdges,graph.stations);});
test("missing edge rejected",()=>assert.throws(()=>checkPatterns(manifest,graph.railEdges.filter(e=>e.serviceId!=="hk_local_umeda_takatsuki"),graph.stations),/missing\/duplicate/));
test("reverse order mismatch rejected",()=>{const m=structuredClone(manifest);m.patterns[0].directions[1].physicalStops.reverse();assert.throws(()=>checkPatterns(m,graph.railEdges,graph.stations),/reverse physical/);});
test("wrong headway rejected",()=>{const m=structuredClone(manifest);m.patterns[0].headwayMinutes=10;assert.throws(()=>checkPatterns(m,graph.railEdges,graph.stations),/metadata mismatch/);});
test("unmapped scoped edge rejected",()=>{const edge=graph.railEdges.find(e=>e.serviceId==="hk_local_umeda_takatsuki");assert.throws(()=>checkPatterns(manifest,[...graph.railEdges,{...edge,serviceId:"extra"}],graph.stations),/unmapped scoped/);});
