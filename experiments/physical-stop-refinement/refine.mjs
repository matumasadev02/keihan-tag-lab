import {createRoutingEngine} from "../../engine/routing/earliest-arrival.mjs";

// Interpolate synthetic stop events only inside an already scheduled segment.
// Preserve every existing stop event; access is a separate experiment switch.
export function refineKnownStops(scenario,restricted,hankyu,allowAccess=false){
 if(typeof allowAccess!=="boolean")throw Error("invalid access policy");
 const directions=new Map(scenario.manifest.directions.map(d=>[d.key,d]));
 const meta=new Map(scenario.manifest.tripMetadata.map(t=>[t.tripId,t]));
 const provenance=new Map(restricted.provenance.map(p=>[p.tripId,p]));
 const map=hankyu.boardStationByPhysicalStop,ids=new Set(restricted.input.stations),added=new Set();
 let insertedEvents=0,refinedTrips=0;
 const trips=restricted.input.trips.map(t=>{
  const p=provenance.get(t.tripId),m=p&&meta.get(p.originalTripId),d=m&&directions.get(m.directionKey);
  if(!d)throw Error("missing trip provenance");
  if(!d.physicalStops)return t;
  const stops=[];
  for(let i=0;i<t.stops.length;i++){
   const a=t.stops[i];stops.push(a);
   if(i===t.stops.length-1)continue;
   const b=t.stops[i+1],k=d.physicalStops.findIndex(s=>map[s]===a.stationId),l=d.physicalStops.findIndex(s=>map[s]===b.stationId);
   if(k<0||l<=k)throw Error("physical stop order mismatch");
   const hidden=d.physicalStops.slice(k+1,l);
   if(hidden.some(s=>Object.hasOwn(map,s)))throw Error("unexpected mapped intermediate stop");
   if(!hidden.length)continue;
   const gap=b.arrival-a.departure;
   if(gap<hidden.length+1)throw Error("insufficient synthetic travel interval");
   hidden.forEach((code,j)=>{
    const stationId="physical_hk_"+code.toLowerCase();
    if(ids.has(stationId))throw Error("station ID collision");
    const time=a.departure+Math.floor(gap*(j+1)/(hidden.length+1));
    added.add(stationId);insertedEvents++;
    stops.push({stationId,platformId:a.platformId,arrival:time,departure:time,canBoard:allowAccess,canAlight:allowAccess});
   });
  }
  if(stops.length!==t.stops.length)refinedTrips++;
  return {...t,stops};
 });
 const hiddenIds=[...added].sort();
 return {input:{...restricted.input,stations:[...ids,...hiddenIds].sort(),trips},hiddenIds,insertedEvents,refinedTrips};
}
export function compareRefined(input,closed,open,startTime,origins){
 const ids=[...input.stations].sort();
 if(!origins.length||new Set(origins).size!==origins.length||!origins.every(s=>ids.includes(s)))throw Error("invalid origins");
 const engines=[input,closed,open].map(createRoutingEngine);
 const result={pairs:0,closedUnchanged:0,openUnchanged:0,openImproved:0,openGained:0,maxGainSeconds:0,changes:[]};
 for(const origin of origins)for(const destination of ids)if(origin!==destination){
  const values=engines.map(e=>e.earliestArrival({origin,destination,startTime})?.elapsedSeconds??null),[a,b,c]=values;
  result.pairs++;
  if(a!==b)throw Error("inaccessible physical refinement changed original OD");
  result.closedUnchanged++;
  if(a===c)result.openUnchanged++;
  else if(a===null){result.openGained++;result.changes.push({origin,destination,elapsedSeconds:values});}
  else if(c===null||c>a)throw Error("opening stops worsened original OD");
  else{result.openImproved++;result.maxGainSeconds=Math.max(result.maxGainSeconds,a-c);result.changes.push({origin,destination,elapsedSeconds:values});}
 }
 return result;
}
