import {createRoutingEngine} from "../../engine/routing/earliest-arrival.mjs";

// Exact pruning: disabling boarding/alighting only removes feasible paths.
// If a baseline optimal path never boards or alights at the locked station,
// that path is still feasible, so the optimum cannot change.
export function compareAccessBatch(input,candidates,startTime,origins=input.stations){
 const ids=[...input.stations].sort();
 if(!Array.isArray(candidates)||!candidates.length||new Set(candidates).size!==candidates.length||!candidates.every(x=>ids.includes(x)))throw Error("invalid candidates");
 if(!Array.isArray(origins)||!origins.length||new Set(origins).size!==origins.length||!origins.every(x=>ids.includes(x)))throw Error("invalid origins");
 if(input.walks.some(w=>candidates.includes(w.fromStationId)||candidates.includes(w.toStationId)))throw Error("walking-linked candidate outside comparison scope");
 const baseline=createRoutingEngine(input);
 const locks=new Map(candidates.map(stationId=>[stationId,createRoutingEngine({...input,trips:input.trips.map(t=>({...t,stops:t.stops.map(s=>s.stationId===stationId?{...s,canBoard:false,canAlight:false}:s)}))})]));
 const results=candidates.map(stationId=>({stationId,totalCommonPairs:(ids.length-1)*(ids.length-2),excludedEndpointPairs:2*(ids.length-1),comparedPairs:0,baselineReachable:0,lockedReachable:0,unchanged:0,worsened:0,lost:0,alreadyUnreachable:0,maxDelaySeconds:0,changes:[],witnessUnchanged:0,unreachableByMonotonicity:0,rerunPairs:0}));
 let baselineSearches=0;
 for(const origin of [...origins].sort())for(const destination of ids)if(origin!==destination){
  const applicable=results.filter(x=>x.stationId!==origin&&x.stationId!==destination);
  if(!applicable.length)continue;
  const q={origin,destination,startTime},route=baseline.earliestArrival(q);
  baselineSearches++;
  const accesses=new Set();
  if(route)for(const a of route.actions){
   if(a.kind==="board")accesses.add(a.from);
   else if(a.kind==="alight")accesses.add(a.station);
   else if(!["continue","walk"].includes(a.kind))throw Error("unexpected initial-origin action "+a.kind);
  }
  for(const row of applicable){
   row.comparedPairs++;
   if(!route){row.alreadyUnreachable++;row.unreachableByMonotonicity++;continue;}
   const a=route.elapsedSeconds;row.baselineReachable++;
   if(!accesses.has(row.stationId)){row.lockedReachable++;row.unchanged++;row.witnessUnchanged++;continue;}
   row.rerunPairs++;
   const b=locks.get(row.stationId).earliestArrival(q)?.elapsedSeconds??null;
   if(b===null){row.lost++;row.changes.push({origin,destination,baseline:a,locked:null});continue;}
   row.lockedReachable++;
   if(b<a)throw Error("restriction improved earliest arrival");
   if(b===a)row.unchanged++;
   else {row.worsened++;row.maxDelaySeconds=Math.max(row.maxDelaySeconds,b-a);row.changes.push({origin,destination,baseline:a,locked:b});}
  }
 }
 return {baselineSearches,results};
}
