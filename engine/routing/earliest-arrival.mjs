// Research routing primitive. No game rules or real timetable guarantees.
export function createRoutingEngine(input){
 const req=(ok,m)=>{if(!ok)throw new TypeError(m)};
 const id=x=>typeof x==="string"&&x.length>0, nat=x=>Number.isSafeInteger(x)&&x>=0;
 const fields=(x,keys,name)=>req(x!==null&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).every(k=>keys.includes(k)),`invalid ${name} fields`);
 const unique=(xs,key,name)=>{const m=new Map();for(const x of xs){const k=key(x);req(!m.has(k),`duplicate ${name}`);m.set(k,x)}return m};
 const cmp=(a,b)=>a<b?-1:a>b?1:0;
 const dense=x=>Array.isArray(x)&&Array.from(x).every((_,i)=>Object.hasOwn(x,i));
 fields(input,["horizon","stations","trips","walks","buffers"],"input");
 const H=input.horizon;req(nat(H),"invalid horizon");const time=x=>nat(x)&&x<=H;
 req(dense(input.stations)&&input.stations.length>0&&input.stations.every(id),"invalid stations");
 const stations=unique(input.stations,x=>x,"station");
 fields(input.buffers,["initial","walk","samePlatform","differentPlatform"],"buffers");
 const buffers={...input.buffers};req(["initial","walk","samePlatform","differentPlatform"].every(k=>nat(buffers[k])),"invalid buffers");
 req(dense(input.trips)&&dense(input.walks),"invalid trips/walks");
 const trips=input.trips.map(tr=>{
  fields(tr,["tripId","serviceId","stops"],"trip");req(id(tr.tripId)&&id(tr.serviceId)&&dense(tr.stops)&&tr.stops.length>=2,"invalid trip");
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
 }).sort((a,b)=>cmp(a.linkId,b.linkId));const walkMap=unique(walks,w=>w.linkId,"walk");
 const departures=new Map([...stations.keys()].map(s=>[s,[]])),outWalk=new Map([...stations.keys()].map(s=>[s,[]]));
 for(const tr of trips)for(let i=0;i<tr.stops.length-1;i++){const s=tr.stops[i];if(s.canBoard)departures.get(s.stationId).push({tr,i,s})}
 for(const a of departures.values())a.sort((x,y)=>x.s.departure-y.s.departure||cmp(x.tr.tripId,y.tr.tripId)||x.i-y.i);
 for(const w of walks)outWalk.get(w.fromStationId).push(w);
 // Validate and normalize the supplied start without guessing actual player state.
 function normalizeQuery(q){
  fields(q,["origin","start","destination","startTime","deadline","maxWalkStreak","maxWalkTotal"],"query");
  const {destination,startTime}=q;
  const deadline=q.deadline===undefined?H:q.deadline;
  req(stations.has(destination)&&time(startTime)&&time(deadline)&&startTime<=deadline,"invalid query bounds/station");
  const capS=q.maxWalkStreak===undefined?null:q.maxWalkStreak;
  const capW=q.maxWalkTotal===undefined?null:q.maxWalkTotal;
  req((capS===null||nat(capS))&&(capW===null||nat(capW)),"invalid walk limits");
  req(Object.hasOwn(q,"origin")!==Object.hasOwn(q,"start"),"specify exactly one of origin/start");
  if(Object.hasOwn(q,"origin")){
   req(stations.has(q.origin),"invalid origin");
   return {destination,startTime,deadline,capS,capW,root:{mode:"off",station:q.origin,context:{kind:"initial"},t:startTime,s:0,w:0}};
  }
  const x=q.start;
  req(x!==null&&typeof x==="object"&&!Array.isArray(x),"invalid start");
  const s=x.walkStreak,w=x.walkTotal;
  req(nat(s)&&nat(w)&&w<=startTime,"invalid initial walking history");
  let root,prefix=null;
  if(x.mode==="off"){
   fields(x,["mode","stationId","context","walkStreak","walkTotal"],"off start");
   req(stations.has(x.stationId)&&s<=w,"invalid off start");
   const ctx=x.context;
   fields(ctx,["kind","platformId","arrivedAt"],"off context");
   req(["initial","walk","alight"].includes(ctx.kind),"invalid off context");
   req(ctx.kind==="alight"?id(ctx.platformId)&&s===0:!Object.hasOwn(ctx,"platformId"),"invalid off platform/history");
   req(ctx.kind!=="initial"||(s===0&&w===0),"invalid initial history");
   req(ctx.kind!=="walk"||s>0,"invalid walk arrival history");
   req(time(ctx.arrivedAt)&&ctx.arrivedAt<=startTime&&w<=ctx.arrivedAt,"invalid context arrival time");
   const context={kind:ctx.kind,...(ctx.kind==="alight"?{platform:ctx.platformId}:{})};
   root={mode:"off",station:x.stationId,context,t:startTime,readySince:ctx.arrivedAt,s,w};
  }else if(x.mode==="on-stop"||x.mode==="on-segment"){
   fields(x,["mode","tripId","stopIndex","walkStreak","walkTotal"],"on start");
   const tr=tripMap.get(x.tripId);
   req(tr&&nat(x.stopIndex)&&x.stopIndex<tr.stops.length&&s===0,"invalid onboard state");
   const i=x.stopIndex,stop=tr.stops[i];
   if(x.mode==="on-stop"){
    req(stop.arrival<=startTime&&startTime<=stop.departure,"outside dwell");
    root={mode:"on",tripId:tr.tripId,index:i,t:startTime,s,w};
   }else{
    const next=tr.stops[i+1];
    req(next&&stop.departure<=startTime&&startTime<next.arrival,"outside running segment");
    // Walking cannot accrue during an already committed running segment.
    // Validate history before evaluating deadline or optional caps.
    req(w<=stop.departure,"invalid onboard walking history");
    root={mode:"on",tripId:tr.tripId,index:i+1,t:next.arrival,s,w};
    prefix={kind:"resume-ride",tripId:tr.tripId,serviceId:tr.serviceId,fromIndex:i,toIndex:i+1,from:stop.stationId,to:next.stationId,start:startTime,end:next.arrival};
   }
  }else if(x.mode==="walk"){
   fields(x,["mode","linkId","remaining","walkStreak","walkTotal"],"walk start");
   const l=walkMap.get(x.linkId);
   req(l&&nat(x.remaining)&&x.remaining>0&&x.remaining<=l.duration&&s>0,"invalid ongoing walk");
   const elapsed=l.duration-x.remaining;
   req(w>=elapsed&&s-1<=w-elapsed,"inconsistent walking history");
   if(x.remaining>deadline-startTime||(capS!==null&&s>capS)||(capW!==null&&(w>capW||x.remaining>capW-w)))return null;
   root={mode:"off",station:l.toStationId,context:{kind:"walk"},t:startTime+x.remaining,s,w:w+x.remaining};
   prefix={kind:"resume-walk",linkId:l.linkId,from:l.fromStationId,to:l.toStationId,start:startTime,end:root.t};
  }else req(false,"unknown start mode");
  if(root.t>deadline||(capS!==null&&root.s>capS)||(capW!==null&&root.w>capW))return null;
  return {destination,startTime,deadline,capS,capW,root,prefix};
 }

 function search(normalized,visit){
  if(normalized===null)return null;
  const {startTime,deadline,capS,capW,root,prefix}=normalized;
  const fronts=new Map(),heap=[];
  let serial=0,expanded=0;
  const less=(a,b)=>a.t<b.t||(a.t===b.t&&a.seq<b.seq);
  function push(a){
   heap.push(a);
   let i=heap.length-1;
   while(i>0){
    const p=Math.floor((i-1)/2);
    if(!less(heap[i],heap[p]))break;
    [heap[i],heap[p]]=[heap[p],heap[i]];
    i=p;
   }
  }
  function pop(){
   const a=heap[0],last=heap.pop();
   if(heap.length){
    heap[0]=last;
    let i=0;
    for(;;){
     let k=i,l=2*i+1,r=l+1;
     if(l<heap.length&&less(heap[l],heap[k]))k=l;
     if(r<heap.length&&less(heap[r],heap[k]))k=r;
     if(k===i)break;
     [heap[i],heap[k]]=[heap[k],heap[i]];
     i=k;
    }
   }
   return a;
  }
  const weak=(a,b)=>a.t<=b.t&&(capS===null||a.s<=b.s)&&(capW===null||a.w<=b.w);
  const key=a=>a.mode==="off"?JSON.stringify(["off",a.station,a.context.kind,a.context.platform??null]):JSON.stringify(["on",a.tripId,a.index]);
  function add(a,prev,action){
   if(a.t>deadline)return;
   const k=key(a),front=fronts.get(k)??[];
   if(front.some(b=>weak(b,a)))return;
   const kept=[];
   for(const b of front){
    if(weak(a,b))b.active=false;
    else kept.push(b);
   }
   // Only active is mutable. Predecessor records remain accessible.
   const n={...a,prev,action,seq:serial++,active:true};kept.push(n);
   fronts.set(k,kept);
   push(n);
  }
  function result(n){
   const actions=[];
   for(let a=n;a;a=a.prev)if(a.action)actions.push(a.action);
   actions.reverse();
   let waitSeconds=0,requiredBufferSeconds=0,rideSeconds=0,walkSeconds=0,boardings=0;
   for(const a of actions){if(a.kind==="board"){boardings++;waitSeconds+=a.departure-a.start;requiredBufferSeconds+=a.requiredBuffer;rideSeconds+=a.end-a.departure}
    else if(a.kind==="continue"||a.kind==="resume-ride")rideSeconds+=a.end-a.start;
    else if(a.kind==="walk"||a.kind==="resume-walk")walkSeconds+=a.end-a.start;}
   return {arrivalTime:n.t,elapsedSeconds:n.t-startTime,actions,metrics:{waitSeconds,requiredBufferSeconds,rideSeconds,walkSeconds,boardings,transfers:Math.max(0,boardings-(root.mode==="on"?0:1))},expandedLabels:expanded,finalWalkStreak:n.s,finalWalkTotal:n.w};
  }
  add(root,null,prefix??null);
  while(heap.length){
   const a=pop();
   if(!a.active)continue;
   expanded++;
   if(a.mode==="off"){
    const found=visit(a,result);
    if(found!==undefined)return found;
    for(const w of outWalk.get(a.station)){
     if(w.duration>deadline-a.t||(capS!==null&&a.s>=capS)||(capW!==null&&w.duration>capW-a.w))continue;
     add({mode:"off",station:w.toStationId,context:{kind:"walk"},t:a.t+w.duration,s:a.s+1,w:a.w+w.duration},a,{kind:"walk",linkId:w.linkId,from:w.fromStationId,to:w.toStationId,start:a.t,end:a.t+w.duration});
    }
    for(const {tr,i,s} of departures.get(a.station)){
     if(s.departure<a.t)continue;
     const b=a.context.kind==="initial"?buffers.initial:a.context.kind==="walk"?buffers.walk:a.context.platform===s.platformId?buffers.samePlatform:buffers.differentPlatform;
     const since=a.readySince??a.t;
     if(s.departure-since<b)continue;
     const remainingBuffer=Math.max(0,b-(a.t-since));
     const next=tr.stops[i+1];
     add({mode:"on",tripId:tr.tripId,index:i+1,t:next.arrival,s:0,w:a.w},a,{kind:"board",tripId:tr.tripId,serviceId:tr.serviceId,fromIndex:i,toIndex:i+1,from:s.stationId,to:next.stationId,start:a.t,departure:s.departure,end:next.arrival,requiredBuffer:remainingBuffer});
    }
   }else{
    const tr=tripMap.get(a.tripId),s=tr.stops[a.index];
    if(s.canAlight)add({mode:"off",station:s.stationId,context:{kind:"alight",platform:s.platformId},t:a.t,s:a.s,w:a.w},a,{kind:"alight",tripId:a.tripId,stopIndex:a.index,station:s.stationId,platform:s.platformId,start:a.t,end:a.t});
    if(a.index+1<tr.stops.length){const next=tr.stops[a.index+1];add({mode:"on",tripId:a.tripId,index:a.index+1,t:next.arrival,s:a.s,w:a.w},a,{kind:"continue",tripId:a.tripId,fromIndex:a.index,toIndex:a.index+1,from:s.stationId,to:next.stationId,start:a.t,departure:s.departure,end:next.arrival})}
   }
  }
  return null;
 }
 function earliestArrival(q){
  const normalized=normalizeQuery(q);
  return search(normalized,(a,result)=>a.station===normalized.destination?result(a):undefined);
 }

 // First off-train label for each requested station, in one search.
 // Unlike earliestArrival, this returns only times, without itineraries.
 function earliestArrivals(q,destinations){
  req(q!==null&&typeof q==="object"&&!Array.isArray(q)&&!Object.hasOwn(q,"destination"),"invalid multi-destination query");
  req(dense(destinations)&&destinations.length>0&&destinations.every(s=>stations.has(s)),"invalid destinations");
  const pending=new Set(destinations),arrivals=new Map();
  req(pending.size===destinations.length,"duplicate destination");
  search(normalizeQuery({...q,destination:destinations[0]}),a=>{
   if(pending.delete(a.station))arrivals.set(a.station,a.t);
   return pending.size===0?arrivals:undefined;
  });
  return arrivals;
 }
 return Object.freeze({earliestArrival,earliestArrivals});
}
