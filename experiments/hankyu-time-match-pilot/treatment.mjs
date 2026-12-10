// Unadopted synthetic time sensitivity, no real timetable claim.
export function makeTreatment(graph,hankyu,extra){
  if(![0,2,4,6].includes(extra))throw Error("invalid T condition");
  const target=new Set(["hk_local_umeda_takatsuki","hk_local_tengachaya_takatsuki"]);
  const pair=(a,b)=>JSON.stringify([a,b].sort());
  const links=new Set([pair("hk_awaji","hk_minami_ibaraki"),pair("hk_minami_ibaraki","hk_ibarakishi"),pair("hk_ibarakishi","hk_takatsukishi")]);
  const affected=e=>target.has(e.serviceId)&&links.has(pair(e.fromStationId,e.toStationId));
  const g=JSON.parse(JSON.stringify(graph)),h=JSON.parse(JSON.stringify(hankyu));
  const edges=g.railEdges.filter(affected);
  if(g.stations.length!==59||edges.length!==6)throw Error("unexpected graph");
  for(const id of target){
    const es=edges.filter(e=>e.serviceId===id);
    if(es.length!==3||new Set(es.map(e=>pair(e.fromStationId,e.toStationId))).size!==3)throw Error("target edges mismatch");
    for(const e of es)e.travelMinutes+=extra;
    const p=h.patterns.find(p=>p.serviceId===id);
    if(!p)throw Error("target pattern missing");
    const stops=p.directions.find(d=>d.directionId==="outbound").boardStops;
    p.projectedTravelMinutes=stops.slice(1).map((to,i)=>{
      const e=g.railEdges.find(e=>e.serviceId===id&&pair(e.fromStationId,e.toStationId)===pair(stops[i],to));
      if(!e)throw Error("missing projected edge");return e.travelMinutes;
    });
  }
  return {graph:g,hankyu:h};
}

export function verifyTreatment(base,trial,extra){
  const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  const target=new Set(["hk_local_umeda_takatsuki","hk_local_tengachaya_takatsuki"]);
  const dirs=base.manifest.directions,td=trial.manifest.directions;
  if(!equal(base.input.stations,trial.input.stations)||!equal(base.input.walks,trial.input.walks)||!equal(base.input.buffers,trial.input.buffers)||base.input.horizon!==trial.input.horizon||!equal(base.manifest.phases,trial.manifest.phases)||dirs.length!==42||td.length!==42)throw Error("invariant inputs changed");
  let changedDirections=0;
  for(let i=0;i<dirs.length;i++){
    const a=dirs[i],b=td[i];
    if(!target.has(a.sourceServiceId)){if(!equal(a,b))throw Error("unaffected direction changed");continue;}
    const strip=d=>({...d,segments:d.segments.map(({travelSeconds,...s})=>s)});
    if(!equal(strip(a),strip(b)))throw Error("direction structure changed");
    const delta=b.segments.map((s,j)=>s.travelSeconds-a.segments[j].travelSeconds);
    const pairs=new Set(["hk_awaji|hk_minami_ibaraki","hk_ibarakishi|hk_minami_ibaraki","hk_ibarakishi|hk_takatsukishi"]);
    if(delta.some((x,j)=>x!==(pairs.has([a.segments[j].fromStationId,a.segments[j].toStationId].sort().join("|"))?extra*60:0))||delta.reduce((x,y)=>x+y,0)!==extra*180)throw Error("unexpected time delta");
    if(extra)changedDirections++;
  }
  const untouched=x=>x.input.trips.filter(t=>!target.has(JSON.parse(t.serviceId)[1])||JSON.parse(t.serviceId)[0]!=="explicit");
  if(!equal(untouched(base),untouched(trial)))throw Error("unaffected trips changed");
  const map=new Map(base.input.trips.map(t=>[t.tripId,t]));
  let changedTrips=0;
  for(const t of trial.input.trips){
    const a=map.get(t.tripId);if(!a)throw Error("new trip origin departure");
    if(a.stops[0].departure!==t.stops[0].departure||t.stops.length>a.stops.length)throw Error("origin or horizon mismatch");
    for(let j=0;j<t.stops.length;j++){const x=a.stops[j],y=t.stops[j];if(x.stationId!==y.stationId||x.platformId!==y.platformId||x.canAlight!==y.canAlight||(!x.canBoard&&y.canBoard)||y.arrival<x.arrival||y.departure<x.departure)throw Error("invalid stop change");}
    if(!equal(a,t))changedTrips++;
  }
  if(extra===0&&!equal(base,trial))throw Error("T0 not identical");
  return {extra,changedDirections,changedTrips,baseTrips:base.input.trips.length,trialTrips:trial.input.trips.length,baseClipped:base.manifest.counts.clipped,trialClipped:trial.manifest.counts.clipped,baseDropped:base.manifest.counts.dropped,trialDropped:trial.manifest.counts.dropped};
}
