import {createRoutingEngine} from "../../engine/routing/earliest-arrival.mjs";
export function compareStationAccess(input,stationId,startTime,origins=input.stations.filter(s=>s!==stationId)){
 if(!input.stations.includes(stationId))throw Error("unknown station");
 if(input.walks.some(w=>w.fromStationId===stationId||w.toStationId===stationId))throw Error("walking-linked station outside comparison scope");
 const ids=input.stations.filter(s=>s!==stationId).sort();
 if(!origins.length||new Set(origins).size!==origins.length||!origins.every(s=>ids.includes(s)))throw Error("invalid origins");
 const baseline=createRoutingEngine(input);
 const restricted={...input,trips:input.trips.map(t=>({...t,stops:t.stops.map(s=>s.stationId===stationId?{...s,canBoard:false,canAlight:false}:s)}))};
 const locked=createRoutingEngine(restricted);
 const result={stationId,totalCommonPairs:ids.length*(ids.length-1),excludedEndpointPairs:2*ids.length,comparedPairs:origins.length*(ids.length-1),baselineReachable:0,lockedReachable:0,unchanged:0,worsened:0,lost:0,alreadyUnreachable:0,maxDelaySeconds:0,changes:[]};
 for(const origin of origins)for(const destination of ids)if(origin!==destination){
  const q={origin,destination,startTime},a=baseline.earliestArrival(q)?.elapsedSeconds??null,b=locked.earliestArrival(q)?.elapsedSeconds??null;
  if(a!==null)result.baselineReachable++;
  if(b!==null)result.lockedReachable++;
  if(a===null){if(b!==null)throw Error("restriction gained reachability");result.alreadyUnreachable++}
  else if(b===null){result.lost++;result.changes.push({origin,destination,baseline:a,locked:b})}
  else if(b<a)throw Error("restriction improved earliest arrival");
  else if(b===a)result.unchanged++;
  else {result.worsened++;result.maxDelaySeconds=Math.max(result.maxDelaySeconds,b-a);result.changes.push({origin,destination,baseline:a,locked:b})}
 }
 return result;
}
