// Restrict existing trips to contiguous permitted segments, retaining absolute times.
const pair=(a,b)=>JSON.stringify([a,b].sort());
const key=(d,s)=>JSON.stringify([d.company,s.line,d.grade,d.sourceServiceId,pair(s.fromStationId,s.toStationId)]);
export function restrictScenario(scenario,config,name,slow=false){
 if(![...config.comparisonCases,"ALLY","ALLT"].includes(name))throw Error("unknown case");
 const full=name.startsWith("ALL"),allowed=new Set();
 for(const g of config.railGroups.filter(g=>name.includes(g.id)))for(let i=1;i<g.stops.length;i++)
  allowed.add(JSON.stringify([g.company,g.line,g.grade,g.serviceId,pair(g.stops[i-1],g.stops[i])]));
 const directions=new Map(scenario.manifest.directions.map(d=>[d.key,d]));
 const metadata=new Map(scenario.manifest.tripMetadata.map(t=>[t.tripId,t]));
 const trips=[],provenance=[];
 for(const t of scenario.input.trips){
  const d=directions.get(metadata.get(t.tripId).directionKey);
  const ok=i=>full||d.grade==="local"||allowed.has(key(d,d.segments[i]));
  let i=0;
  while(i<t.stops.length-1){
   if(!ok(i)){i++;continue;}
   const first=i;while(i<t.stops.length-1&&ok(i))i++;
   const last=i;
   const tripId=first===0&&last===t.stops.length-1?t.tripId:JSON.stringify(["restricted",t.tripId,first,last]);
   const stops=t.stops.slice(first,last+1).map((s,j)=>({...s,canBoard:j<last-first&&s.canBoard,canAlight:j>0&&s.canAlight}));
   trips.push({...t,tripId,stops});
   provenance.push({tripId,originalTripId:t.tripId,first,last});
  }
 }
 const walks=[...scenario.input.walks];
 for(const w of config.walkCandidates.filter(w=>name.includes(w.id)))for(const [a,b] of [[w.fromStationId,w.toStationId],[w.toStationId,w.fromStationId]])
  walks.push({linkId:JSON.stringify(["candidate",w.id,a,b]),fromStationId:a,toStationId:b,duration:60*(slow?w.slowMinutes:w.walkMinutes)});
 return {input:{...scenario.input,trips,walks},provenance};
}
