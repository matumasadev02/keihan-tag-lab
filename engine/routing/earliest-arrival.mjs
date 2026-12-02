// Research routing primitive. No game rules or real timetable guarantees.
export function createRoutingEngine(input){
 const req=(ok,m)=>{if(!ok)throw new TypeError(m)};
 const id=x=>typeof x==="string"&&x.length>0, nat=x=>Number.isSafeInteger(x)&&x>=0;
 const fields=(x,keys,name)=>req(x!==null&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).every(k=>keys.includes(k)),`invalid ${name} fields`);
 const unique=(xs,key,name)=>{const m=new Map();for(const x of xs){const k=key(x);req(!m.has(k),`duplicate ${name}`);m.set(k,x)}return m};
 const cmp=(a,b)=>a<b?-1:a>b?1:0;
 fields(input,["horizon","stations","trips","walks","buffers"],"input");
 const H=input.horizon;req(nat(H),"invalid horizon");const time=x=>nat(x)&&x<=H;
 req(Array.isArray(input.stations)&&input.stations.length>0&&input.stations.every(id),"invalid stations");
 const stations=unique(input.stations,x=>x,"station");
 fields(input.buffers,["initial","walk","samePlatform","differentPlatform"],"buffers");
 const buffers={...input.buffers};req(["initial","walk","samePlatform","differentPlatform"].every(k=>nat(buffers[k])),"invalid buffers");
 req(Array.isArray(input.trips)&&Array.isArray(input.walks),"invalid trips/walks");
 const trips=input.trips.map(tr=>{
  fields(tr,["tripId","serviceId","stops"],"trip");req(id(tr.tripId)&&id(tr.serviceId)&&Array.isArray(tr.stops)&&tr.stops.length>=2,"invalid trip");
  const seen=new Set();
  const stops=tr.stops.map((s,i)=>{
   fields(s,["stationId","platformId","arrival","departure","canBoard","canAlight"],"stop");
   req(stations.has(s.stationId)&&id(s.platformId)&&time(s.arrival)&&time(s.departure)&&s.arrival<=s.departure&&typeof s.canBoard==="boolean"&&typeof s.canAlight==="boolean","invalid stop");
   req(!seen.has(s.stationId),"repeated station in trip");seen.add(s.stationId);
   if(i)req(tr.stops[i-1].departure<s.arrival,"invalid trip chronology");
   return {...s};
  });
  return {tripId:tr.tripId,serviceId:tr.serviceId,stops};
 }).sort((a,b)=>cmp(a.tripId,b.tripId));
 const tripMap=unique(trips,t=>t.tripId,"trip");
 const walks=input.walks.map(w=>{
  fields(w,["linkId","fromStationId","toStationId","duration"],"walk");req(id(w.linkId)&&stations.has(w.fromStationId)&&stations.has(w.toStationId)&&w.fromStationId!==w.toStationId&&nat(w.duration)&&w.duration>0,"invalid walk");return {...w};
 }).sort((a,b)=>cmp(a.linkId,b.linkId));unique(walks,w=>w.linkId,"walk");
 const departures=new Map([...stations.keys()].map(s=>[s,[]])),outWalk=new Map([...stations.keys()].map(s=>[s,[]]));
 for(const tr of trips)for(let i=0;i<tr.stops.length-1;i++){const s=tr.stops[i];if(s.canBoard)departures.get(s.stationId).push({tr,i,s})}
 for(const a of departures.values())a.sort((x,y)=>x.s.departure-y.s.departure||cmp(x.tr.tripId,y.tr.tripId)||x.i-y.i);
 for(const w of walks)outWalk.get(w.fromStationId).push(w);
 function earliestArrival(q){
  fields(q,["origin","destination","startTime","deadline","maxWalkStreak","maxWalkTotal"],"query");
  const {origin,destination,startTime}=q,deadline=q.deadline===undefined?H:q.deadline;
  req(stations.has(origin)&&stations.has(destination)&&time(startTime)&&time(deadline)&&startTime<=deadline,"invalid query bounds/station");
  const capS=q.maxWalkStreak===undefined?null:q.maxWalkStreak,capW=q.maxWalkTotal===undefined?null:q.maxWalkTotal;
  req((capS===null||nat(capS))&&(capW===null||nat(capW)),"invalid walk limits");
  const fronts=new Map(),heap=[];let serial=0,expanded=0;
  const less=(a,b)=>a.t<b.t||(a.t===b.t&&a.seq<b.seq);
  function push(a){heap.push(a);let i=heap.length-1;while(i>0){const p=Math.floor((i-1)/2);if(!less(heap[i],heap[p]))break;[heap[i],heap[p]]=[heap[p],heap[i]];i=p}}
  function pop(){const a=heap[0],last=heap.pop();if(heap.length){heap[0]=last;let i=0;for(;;){let k=i,l=2*i+1,r=l+1;if(l<heap.length&&less(heap[l],heap[k]))k=l;if(r<heap.length&&less(heap[r],heap[k]))k=r;if(k===i)break;[heap[i],heap[k]]=[heap[k],heap[i]];i=k}}return a}
  const weak=(a,b)=>a.t<=b.t&&(capS===null||a.s<=b.s)&&(capW===null||a.w<=b.w);
  const key=a=>a.mode==="off"?JSON.stringify(["off",a.station,a.context.kind,a.context.platform??null]):JSON.stringify(["on",a.tripId,a.index]);
  function add(a,prev,action){
   if(a.t>deadline)return;
   const k=key(a),front=fronts.get(k)??[];
   if(front.some(b=>weak(b,a)))return;
   const kept=[];for(const b of front){if(weak(a,b))b.active=false;else kept.push(b)}
   // Only active is mutable. Predecessor records remain accessible.
   const n={...a,prev,action,seq:serial++,active:true};kept.push(n);fronts.set(k,kept);push(n);
  }
  function result(n){
   const actions=[];for(let a=n;a.prev;a=a.prev)actions.push(a.action);actions.reverse();
   let waitSeconds=0,requiredBufferSeconds=0,rideSeconds=0,walkSeconds=0,boardings=0;
   for(const a of actions){if(a.kind==="board"){boardings++;waitSeconds+=a.departure-a.start;requiredBufferSeconds+=a.requiredBuffer;rideSeconds+=a.end-a.departure}
    else if(a.kind==="continue")rideSeconds+=a.end-a.start;
    else if(a.kind==="walk")walkSeconds+=a.end-a.start;}
   return {arrivalTime:n.t,elapsedSeconds:n.t-startTime,actions,metrics:{waitSeconds,requiredBufferSeconds,rideSeconds,walkSeconds,boardings,transfers:Math.max(0,boardings-1)},expandedLabels:expanded};
  }
  add({mode:"off",station:origin,context:{kind:"initial"},t:startTime,s:0,w:0},null,null);
  while(heap.length){
   const a=pop();if(!a.active)continue;expanded++;
   if(a.mode==="off"){
    if(a.station===destination)return result(a);
    for(const w of outWalk.get(a.station)){
     if(w.duration>deadline-a.t||(capS!==null&&a.s>=capS)||(capW!==null&&w.duration>capW-a.w))continue;
     add({mode:"off",station:w.toStationId,context:{kind:"walk"},t:a.t+w.duration,s:a.s+1,w:a.w+w.duration},a,{kind:"walk",linkId:w.linkId,from:w.fromStationId,to:w.toStationId,start:a.t,end:a.t+w.duration});
    }
    for(const {tr,i,s} of departures.get(a.station)){
     if(s.departure<a.t)continue;
     const b=a.context.kind==="initial"?buffers.initial:a.context.kind==="walk"?buffers.walk:a.context.platform===s.platformId?buffers.samePlatform:buffers.differentPlatform;
     if(s.departure-a.t<b)continue;
     const next=tr.stops[i+1];
     add({mode:"on",tripId:tr.tripId,index:i+1,t:next.arrival,s:0,w:a.w},a,{kind:"board",tripId:tr.tripId,serviceId:tr.serviceId,fromIndex:i,toIndex:i+1,from:s.stationId,to:next.stationId,start:a.t,departure:s.departure,end:next.arrival,requiredBuffer:b});
    }
   }else{
    const tr=tripMap.get(a.tripId),s=tr.stops[a.index];
    if(s.canAlight)add({mode:"off",station:s.stationId,context:{kind:"alight",platform:s.platformId},t:a.t,s:a.s,w:a.w},a,{kind:"alight",tripId:a.tripId,stopIndex:a.index,station:s.stationId,platform:s.platformId,start:a.t,end:a.t});
    if(a.index+1<tr.stops.length){const next=tr.stops[a.index+1];add({mode:"on",tripId:a.tripId,index:a.index+1,t:next.arrival,s:a.s,w:a.w},a,{kind:"continue",tripId:a.tripId,fromIndex:a.index,toIndex:a.index+1,from:s.stationId,to:next.stationId,start:a.t,departure:s.departure,end:next.arrival})}
   }
  }
  return null;
 }
 return Object.freeze({earliestArrival});
}
