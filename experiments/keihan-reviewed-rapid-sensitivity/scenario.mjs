import {generatePeriodicSchedule} from "../../engine/routing/periodic-schedule.mjs";

const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const req=(ok,msg)=>{if(!ok)throw Error(msg)};
export function makeReviewedScenario(graph,hankyu,options,obs,evidence,variant){
 req(["baseline","rapid3","reviewed"].includes(variant),"unknown variant");
 const original=generatePeriodicSchedule(graph,hankyu,options);
 if(variant==="baseline")return original;
 const selected=original.manifest.directions.filter(d=>d.serviceId===obs.serviceId);
 req(selected.length===2&&evidence.status==="image_verified_four_trip_sample_only"&&evidence.targets.length===2,"unexpected scope");
 const patched=new Map();
 for(const d of selected){
  const o=obs.directions.find(x=>x.compilerDirectionId===d.directionId);
  const v=evidence.targets.find(x=>x.compilerDirectionId===d.directionId&&x.serviceId===d.serviceId);
  req(o&&v&&v.visualVersionVerified&&v.individualTripsVerified&&o.trips.length===2,"missing reviewed observations");
  req(eq(o.trips[0].segments,o.trips[1].segments)&&o.trips[0].segments.length===d.segments.length,"inconsistent observed segments");
  const updates=o.trips[0].segments;
  const values=new Map();
  for(let i=0;i<updates.length;i++){
   const s=updates[i],b=d.segments[i];
   req(b.fromStationId===s.from&&b.toStationId===s.to&&b.travelSeconds===60*s.modelMinutes,"baseline changed");
   req(d.headwaySeconds===60*s.modelHeadwayMinutes&&o.observedOriginHeadwayMinutes===s.modelHeadwayMinutes,"headway mismatch");
   const key=JSON.stringify([s.from,s.to].sort());
   const mins=variant==="rapid3"?(key===JSON.stringify(["kh_kyobashi","kh_temmabashi"])?3:s.modelMinutes):s.observedMinutes;
   req(Number.isSafeInteger(mins)&&mins>0,"bad candidate interval");
   values.set(key,mins);
  }
  let hits=0;
  const g={...graph,railEdges:graph.railEdges.map(e=>{
   if(JSON.stringify(["explicit",e.serviceId])!==obs.serviceId)return e;
   const key=JSON.stringify([e.fromStationId,e.toStationId].sort());
   req(values.has(key),"unexpected target edge");hits++;
   return {...e,travelMinutes:values.get(key)};
  })};
  req(hits===values.size,"missing target edge");
  const changed=generatePeriodicSchedule(g,hankyu,options);
  req(eq(changed.manifest.phases,original.manifest.phases),"phase changed");
  patched.set(d.key,changed);
 }
 // Use complete compiler-generated directions and trips (including horizon clipping).
 const directions=original.manifest.directions.map(d=>patched.has(d.key)?patched.get(d.key).manifest.directions.find(x=>x.key===d.key):d);
 const metadata=[],trips=[];
 for(const d of directions){
  const s=patched.get(d.key)??original;
  const ms=s.manifest.tripMetadata.filter(m=>m.directionKey===d.key);
  const ids=new Set(ms.map(m=>m.tripId));
  const ts=s.input.trips.filter(t=>ids.has(t.tripId));
  req(ts.length===ms.length,"trip metadata mismatch");
  metadata.push(...ms);trips.push(...ts);
 }
 req(new Set(trips.map(t=>t.tripId)).size===trips.length,"duplicate trip");
 const counts={...original.manifest.counts,trips:trips.length,clipped:metadata.filter(m=>m.truncated).length,dropped:original.manifest.counts.candidates-trips.length};
 return {input:{...original.input,trips},manifest:{...original.manifest,status:"synthetic-reviewed-rapid-sensitivity",directions,tripMetadata:metadata,counts}};
}
