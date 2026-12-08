import {createRoutingEngine} from "../../engine/routing/earliest-arrival.mjs";
export function compareAccessGroups(input,groups,startTime){
 const ids=[...input.stations].sort(),names=new Set(),entries=groups.map(g=>{
  if(typeof g.name!=="string"||!g.name||names.has(g.name)||!Array.isArray(g.stations)||!g.stations.length||new Set(g.stations).size!==g.stations.length||!g.stations.every(s=>ids.includes(s))||g.stations.length>ids.length-2)throw Error("invalid group");
  names.add(g.name);
  const locked=new Set(g.stations);
  if(input.walks.some(w=>locked.has(w.fromStationId)||locked.has(w.toStationId)))throw Error("walking-linked candidate outside scope");
  const n=ids.length-locked.size;
  return {locked,engine:createRoutingEngine({...input,trips:input.trips.map(t=>({...t,stops:t.stops.map(s=>locked.has(s.stationId)?{...s,canBoard:false,canAlight:false}:s)}))}),row:{name:g.name,stations:[...locked].sort(),commonPairs:n*(n-1),excludedEndpointPairs:ids.length*(ids.length-1)-n*(n-1),comparedPairs:0,baselineReachable:0,lockedReachable:0,unchanged:0,worsened:0,lost:0,alreadyUnreachable:0,witnessUnchanged:0,unreachableByMonotonicity:0,rerunPairs:0,maxDelaySeconds:0,changes:[]}};
 });
 const baseline=createRoutingEngine(input);
 let baselineSearches=0;
 for(const origin of ids)for(const destination of ids)if(origin!==destination){
  const applicable=entries.filter(e=>!e.locked.has(origin)&&!e.locked.has(destination));
  if(!applicable.length)continue;
  const q={origin,destination,startTime},route=baseline.earliestArrival(q),accesses=new Set();
  baselineSearches++;
  if(route)for(const a of route.actions){
   if(a.kind==="board")accesses.add(a.from);
   else if(a.kind==="alight")accesses.add(a.station);
   else if(!["continue","walk"].includes(a.kind))throw Error("unexpected action");
  }
  for(const e of applicable){
   const row=e.row;row.comparedPairs++;
   if(!route){row.alreadyUnreachable++;row.unreachableByMonotonicity++;continue;}
   row.baselineReachable++;
   if(![...accesses].some(s=>e.locked.has(s))){row.witnessUnchanged++;row.unchanged++;row.lockedReachable++;continue;}
   row.rerunPairs++;
   const a=route.elapsedSeconds,b=e.engine.earliestArrival(q)?.elapsedSeconds??null;
   if(b===null){row.lost++;row.changes.push({origin,destination,baseline:a,locked:null});continue;}
   row.lockedReachable++;
   if(b<a)throw Error("restriction improved earliest arrival");
   if(b===a)row.unchanged++;
   else{row.worsened++;row.maxDelaySeconds=Math.max(row.maxDelaySeconds,b-a);row.changes.push({origin,destination,baseline:a,locked:b});}
  }
 }
 return {baselineSearches,results:entries.map(e=>e.row)};
}
