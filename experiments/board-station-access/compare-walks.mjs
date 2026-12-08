import {createRoutingEngine} from "../../engine/routing/earliest-arrival.mjs";
// Competition endpoints only: retain every transport stop and access permission.
export function compareWalkCandidates(baseline,expanded,excluded,startTime,offset=0,count=50){
 const ids=[...baseline.stations].sort(),blocked=new Set(excluded);
 if(blocked.size!==excluded.length||!excluded.every(x=>ids.includes(x)))throw Error("invalid exclusion");
 const common=ids.filter(x=>!blocked.has(x));
 if(!Number.isSafeInteger(offset)||!Number.isSafeInteger(count)||offset<0||count<1||offset+count>common.length)throw Error("invalid slice");
 if(JSON.stringify(baseline.stations)!==JSON.stringify(expanded.stations)||JSON.stringify(baseline.trips)!==JSON.stringify(expanded.trips)||baseline.horizon!==expanded.horizon||JSON.stringify(baseline.buffers)!==JSON.stringify(expanded.buffers))throw Error("non-walk input changed");
 const walks=new Map(expanded.walks.map(w=>[w.linkId,JSON.stringify(w)]));
 if(!baseline.walks.every(w=>walks.get(w.linkId)===JSON.stringify(w)))throw Error("baseline walk missing");
 const a=createRoutingEngine(baseline),b=createRoutingEngine(expanded);
 const origins=common.slice(offset,offset+count);
 const result={offset,count,origins,endpointCount:common.length,comparedPairs:0,improved:0,unchanged:0,gained:0,alreadyUnreachable:0,maxGainSeconds:0,baselineWithin1800:0,expandedWithin1800:0,baselineWithin3600:0,expandedWithin3600:0,changes:[]};
 for(const origin of origins)for(const destination of common)if(origin!==destination){
  const q={origin,destination,startTime},x=a.earliestArrival(q)?.elapsedSeconds??null,y=b.earliestArrival(q)?.elapsedSeconds??null;
  result.comparedPairs++;
  for(const [key,t] of [["baseline",x],["expanded",y]])if(t!==null){if(t<=1800)result[key+"Within1800"]++;if(t<=3600)result[key+"Within3600"]++;}
  if(x===null){if(y===null)result.alreadyUnreachable++;else{result.gained++;result.changes.push({origin,destination,baseline:x,expanded:y});}}
  else if(y===null||y>x)throw Error("adding walk worsened earliest arrival");
  else if(y===x)result.unchanged++;
  else{result.improved++;result.maxGainSeconds=Math.max(result.maxGainSeconds,x-y);result.changes.push({origin,destination,baseline:x,expanded:y});}
 }
 return result;
}
