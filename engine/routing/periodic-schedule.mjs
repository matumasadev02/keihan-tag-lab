// E2 synthetic timetable adapter; no live timetable or game-rule claims.
import {validateGraph} from "../../scripts/validate-graph.mjs";

const cmp = (a,b) => a < b ? -1 : a > b ? 1 : 0;
const req = (ok,message) => { if (!ok) throw new TypeError(message); };
const nat = n => Number.isSafeInteger(n) && n >= 0;
const dense = a => Array.isArray(a) && Array.from(a).every((_,i) => Object.hasOwn(a,i));
const nonempty = s => typeof s === "string" && s.length > 0;
const fields = (x,keys,name) => req(x !== null && typeof x === "object" && !Array.isArray(x) && Object.keys(x).every(k => keys.includes(k)), "invalid "+name+" fields");
const tuple = xs => JSON.stringify(xs);
const pair = (a,b) => tuple([a,b].sort(cmp));
const eq = (a,b) => tuple(a) === tuple(b);
function seconds(minutes){
 const n=minutes*60;
 req(Number.isSafeInteger(n)&&n>0,"invalid seconds conversion");
 return n;
}
function serviceKey(edge){
 if(Object.hasOwn(edge,"serviceId"))return tuple(["explicit",edge.serviceId]);
 const line=edge.company==="keihan"&&["kh_main","kh_oto"].includes(edge.line)?"kh_main_oto":edge.line;
 return tuple(["fallback",edge.company,line,edge.grade]);
}
// Stable unsigned 32-bit hash of seed and direction ID; not a random draw per query.
function phaseFor(seed,key,headway){
 let x=(2166136261^seed)>>>0;
 for(let i=0;i<key.length;i++)x=Math.imul(x^key.charCodeAt(i),16777619)>>>0;
 return x%headway;
}

export function compilePeriodicDirections(graph,hankyu){
 req(graph&&dense(graph.stations)&&dense(graph.railEdges)&&dense(graph.walkEdges),"invalid graph arrays");
 validateGraph(graph);
 req(hankyu?.version===1&&dense(hankyu.patterns)&&hankyu.boardStationByPhysicalStop&&typeof hankyu.boardStationByPhysicalStop==="object","invalid Hankyu manifest");
 const patterns=new Map();
 for(const p of hankyu.patterns){
  req(nonempty(p.serviceId)&&!patterns.has(p.serviceId),"duplicate/invalid Hankyu pattern");
  patterns.set(p.serviceId,p);
 }
 const groups=new Map();
 for(const edge of graph.railEdges){
  const key=serviceKey(edge);
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push(edge);
 }
 const used=new Set(),directions=[];
 for(const [serviceId,edges] of [...groups].sort(([a],[b])=>cmp(a,b))){
  const first=edges[0],headwaySeconds=seconds(first.headwayMinutes);
  req(edges.every(e=>e.headwayMinutes===first.headwayMinutes),"mixed headways: "+serviceId);
  const adjacent=new Map(),byPair=new Map();
  for(const e of edges){
   for(const [a,b] of [[e.fromStationId,e.toStationId],[e.toStationId,e.fromStationId]]){
    if(!adjacent.has(a))adjacent.set(a,[]);
    adjacent.get(a).push(b);
   }
   byPair.set(pair(e.fromStationId,e.toStationId),e);
  }
  // validateGraph already proved a simple undirected path; choose canonical endpoint.
  const endpoints=[...adjacent].filter(([,ns])=>ns.length===1).map(([id])=>id).sort(cmp);
  const order=[endpoints[0]];
  while(order.length<adjacent.size){
   const previous=order[order.length-2];
   const next=adjacent.get(order[order.length-1]).find(id=>id!==previous);
   req(next!==undefined,"broken service path");
   order.push(next);
  }
  const p=patterns.get(first.serviceId);
  let variants;
  const needsHankyu=first.company==="hankyu"&&edges.some(e=>e.line==="hk_kyoto"||e.line==="hk_senri");
  if(needsHankyu){
   req(p&&p.grade===first.grade&&p.headwayMinutes===first.headwayMinutes,"missing/inconsistent Hankyu pattern: "+serviceId);
   req(dense(p.directions)&&p.directions.length===2&&dense(p.projectedTravelMinutes),"invalid Hankyu directions");
   const out=p.directions.find(d=>d.directionId==="outbound"),back=p.directions.find(d=>d.directionId==="inbound");
   req(out&&back,"missing Hankyu direction");
   for(const d of [out,back]){
    req(dense(d.physicalStops)&&d.physicalStops.every(nonempty)&&new Set(d.physicalStops).size===d.physicalStops.length&&dense(d.boardStops),"invalid physical stops");
    const mapped=d.physicalStops.filter(id=>Object.hasOwn(hankyu.boardStationByPhysicalStop,id)).map(id=>hankyu.boardStationByPhysicalStop[id]);
    req(eq(mapped,d.boardStops),"Hankyu projection mismatch");
    req(eq(d.boardStops,order)||eq(d.boardStops,[...order].reverse()),"Hankyu path mismatch");
   }
   req(eq(back.physicalStops,[...out.physicalStops].reverse())&&eq(back.boardStops,[...out.boardStops].reverse()),"Hankyu directions not reverse");
   const travel=out.boardStops.slice(1).map((b,i)=>byPair.get(pair(out.boardStops[i],b)).travelMinutes);
   req(eq(travel,p.projectedTravelMinutes),"Hankyu projected times mismatch");
   used.add(p.serviceId);
   variants=[out,back].map(d=>({directionId:d.directionId,boardStops:[...d.boardStops],physicalStops:[...d.physicalStops],physicalScope:"known-stop-order-only"}));
  }else{
   req(!p,"unexpected Hankyu pattern for non-projected service");
   variants=[{directionId:"forward",boardStops:order,physicalStops:null,physicalScope:"board-projection-only"},{directionId:"reverse",boardStops:[...order].reverse(),physicalStops:null,physicalScope:"board-projection-only"}];
  }
  for(const d of variants){
   const segments=d.boardStops.slice(1).map((b,i)=>{
    const fromStationId=d.boardStops[i],edge=byPair.get(pair(fromStationId,b));
    return {fromStationId,toStationId:b,line:edge.line,travelSeconds:seconds(edge.travelMinutes)};
   });
   const key=tuple([serviceId,d.directionId]);
   directions.push({key,serviceId,sourceServiceId:first.serviceId??null,company:first.company,grade:first.grade,headwaySeconds,...d,segments});
  }
 }
 req(used.size===patterns.size,"unused Hankyu pattern");
 return directions.sort((a,b)=>cmp(a.key,b.key));
}

export function generatePeriodicSchedule(graph,hankyu,options){
 fields(options,["horizon","firstDeparture","lastDeparture","dwellSeconds","seed","phases","buffers"],"schedule options");
 const {horizon:H,firstDeparture:F,lastDeparture:L,dwellSeconds:D}=options;
 req(nat(H)&&nat(F)&&nat(L)&&F<=L&&L<=H&&nat(D),"invalid operating window/dwell");
 req(Object.hasOwn(options,"seed")!==Object.hasOwn(options,"phases"),"specify exactly one seed or phases");
 if(Object.hasOwn(options,"seed"))req(nat(options.seed)&&options.seed<=0xffffffff,"seed must be uint32");
 fields(options.buffers,["initial","walk","samePlatform","differentPlatform"],"buffers");
 req(["initial","walk","samePlatform","differentPlatform"].every(k=>nat(options.buffers[k])),"invalid buffers");
 const directions=compilePeriodicDirections(graph,hankyu);
 let phaseMap;
 if(Object.hasOwn(options,"phases")){
  req(dense(options.phases),"invalid phase vector");
  phaseMap=new Map();
  for(const p of options.phases){
   fields(p,["key","phaseSeconds"],"phase");
   req(nonempty(p.key)&&nat(p.phaseSeconds)&&!phaseMap.has(p.key),"invalid/duplicate phase");
   phaseMap.set(p.key,p.phaseSeconds);
  }
  req(phaseMap.size===directions.length,"phase vector must cover all directions");
 }
 const phases=directions.map(d=>{
  const phaseSeconds=phaseMap?phaseMap.get(d.key):phaseFor(options.seed,d.key,d.headwaySeconds);
  req(nat(phaseSeconds)&&phaseSeconds<d.headwaySeconds,"missing/out-of-range phase: "+d.key);
  return {key:d.key,phaseSeconds};
 });
 // The board edge value is an elapsed departure-to-departure interval
 // at intermediate stations, and departure-to-arrival at the terminal.
 // Allocate dwell within the edge, not on top of the approximate time.
 const templates=directions.map((d,i)=>{
  let offset=0;
  const stops=[{stationId:d.boardStops[0],arrival:0,departure:0}];
  for(let j=0;j<d.segments.length;j++){
   const duration=d.segments[j].travelSeconds;
   const dwell=j===d.segments.length-1?0:D;
   req(dwell<duration,"dwell leaves no running time: "+d.key);
   req(duration<=Number.MAX_SAFE_INTEGER-offset,"trip duration overflow");
   offset+=duration;
   stops.push({stationId:d.boardStops[j+1],arrival:offset-dwell,departure:offset});
  }
  const h=d.headwaySeconds,phase=phases[i].phaseSeconds;
  const remainder=F%h;
  const gap=phase>=remainder?phase-remainder:h-(remainder-phase);
  // First origin departure at or after F, matching absolute phase.
  const count=gap>L-F?0:Math.floor((L-F-gap)/h)+1;
  return {d,stops,gap,count};
 });
 // Explicit materialization guard; fail before allocating, never silently truncate
 // a requested scenario on account of computational budget.
 let candidates=0,upperStopCount=0;
 for(const t of templates){
  req(t.count<=100000-candidates,"too many candidate departures");
  candidates+=t.count;
  req(t.count<=Math.floor((1000000-upperStopCount)/t.stops.length),"too many candidate stop events");
  upperStopCount+=t.count*t.stops.length;
 }
 const trips=[],tripMetadata=[];
 let dropped=0,clipped=0;
 for(const t of templates){
  const {d,stops,gap,count}=t;
  for(let k=0;k<count;k++){
   const departure=F+gap+k*d.headwaySeconds;
   const available=H-departure;
   const included=stops.filter(s=>s.arrival<=available);
   if(included.length<2){dropped++;continue;}
   const tripId=tuple([d.key,departure]);
   const truncated=included.length<stops.length;
   if(truncated)clipped++;
   const events=included.map((s,i)=>({
    stationId:s.stationId,
    // Synthetic proxy, not a measured platform. Same direction/service shares proxy.
    platformId:d.key,
    arrival:departure+s.arrival,
    departure:departure+Math.min(s.departure,available),
    canBoard:i<included.length-1,
    canAlight:i>0
   }));
   trips.push({tripId,serviceId:d.serviceId,stops:events});
   tripMetadata.push({tripId,directionKey:d.key,originDeparture:departure,truncated,fullStopCount:stops.length});
  }
 }
 const walks=graph.walkEdges.flatMap(e=>[[e.fromStationId,e.toStationId],[e.toStationId,e.fromStationId]].map(([fromStationId,toStationId])=>({linkId:tuple(["walk",fromStationId,toStationId]),fromStationId,toStationId,duration:seconds(e.walkMinutes)}))).sort((a,b)=>cmp(a.linkId,b.linkId));
 return {
  input:{horizon:H,stations:graph.stations.map(s=>s.id).sort(cmp),trips,walks,buffers:{...options.buffers}},
  manifest:{version:1,status:"synthetic-periodic-board-projection",window:{horizon:H,firstDeparture:F,lastDeparture:L},dwellSeconds:D,seed:phaseMap?null:options.seed,phases,directions,tripMetadata,counts:{services:directions.length/2,directions:directions.length,candidates,trips:trips.length,clipped,dropped,walkLinks:walks.length}}
 };
}
