// Research-only comparison. No changes to E2, graph data, or official rules.
import {generatePeriodicSchedule} from "../../engine/routing/periodic-schedule.mjs";
const tem="kh_temmabashi",kyo="kh_kyobashi";
const pair=e=>e.company==="keihan"&&[e.fromStationId,e.toStationId].includes(tem)&&[e.fromStationId,e.toStationId].includes(kyo);
const patch=(graph,grades)=>({...graph,railEdges:graph.railEdges.map(e=>pair(e)&&grades.includes(e.grade)?{...e,travelMinutes:3}:e)});
export function makeSensitivityScenario(graph,hankyu,options,variant){
 if(!["baseline","rapid3","directional"].includes(variant))throw Error("unknown sensitivity variant");
 const original=generatePeriodicSchedule(graph,hankyu,options);
 if(variant==="baseline")return original;
 for(const grade of ["express","rapid_express"]){
  const hits=graph.railEdges.filter(e=>pair(e)&&e.grade===grade);
  if(hits.length!==1||hits[0].travelMinutes!==4)throw Error("baseline target changed: "+grade);
 }
 const rapid=generatePeriodicSchedule(patch(graph,["rapid_express"]),hankyu,options);
 if(variant==="rapid3")return rapid;
 // Rebuild all affected trips from their origin, including clipping near horizon.
 // Merge whole direction schedules, not individual stop times or partial trips.
 const both=generatePeriodicSchedule(patch(graph,["rapid_express","express"]),hankyu,options);
 const selected=new Set(rapid.manifest.directions.filter(d=>d.company==="keihan"&&d.grade==="express"&&d.segments.some(s=>s.fromStationId===kyo&&s.toStationId===tem)).map(d=>d.key));
 if(selected.size!==1)throw Error("expected one downbound express direction");
 const take=(a,b,key)=>[...a.filter(x=>!selected.has(key(x))),...b.filter(x=>selected.has(key(x)))];
 const directions=take(rapid.manifest.directions,both.manifest.directions,d=>d.key).sort((a,b)=>a.key<b.key?-1:a.key>b.key?1:0);
 const metadata=take(rapid.manifest.tripMetadata,both.manifest.tripMetadata,t=>t.directionKey);
 const tripIds=new Set(metadata.map(x=>x.tripId));
 const idsA=new Set(rapid.manifest.tripMetadata.filter(x=>!selected.has(x.directionKey)).map(x=>x.tripId));
 const idsB=new Set(both.manifest.tripMetadata.filter(x=>selected.has(x.directionKey)).map(x=>x.tripId));
 const trips=[...rapid.input.trips.filter(t=>idsA.has(t.tripId)),...both.input.trips.filter(t=>idsB.has(t.tripId))];
 if(tripIds.size!==metadata.length||trips.length!==metadata.length||new Set(trips.map(t=>t.tripId)).size!==trips.length)throw Error("inconsistent trip selection");
 const rank=new Map(directions.map((d,i)=>[d.key,i])),meta=new Map(metadata.map(m=>[m.tripId,m]));
 const order=(a,b)=>rank.get(a.directionKey)-rank.get(b.directionKey)||a.originDeparture-b.originDeparture;
 metadata.sort(order);trips.sort((a,b)=>order(meta.get(a.tripId),meta.get(b.tripId)));
 const {firstDeparture:F,lastDeparture:L}=options;
 const phaseMap=new Map(rapid.manifest.phases.map(p=>[p.key,p.phaseSeconds]));
 const candidates=directions.reduce((n,d)=>{
  const gap=(phaseMap.get(d.key)-F%d.headwaySeconds+d.headwaySeconds)%d.headwaySeconds;
  return n+(gap>L-F?0:Math.floor((L-F-gap)/d.headwaySeconds)+1);
 },0);
 return {input:{...rapid.input,trips},manifest:{...rapid.manifest,status:"synthetic-directional-sensitivity",directions,tripMetadata:metadata,counts:{...rapid.manifest.counts,candidates,trips:trips.length,clipped:metadata.filter(m=>m.truncated).length,dropped:candidates-trips.length}}};
}
