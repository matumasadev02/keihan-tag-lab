import test from "node:test";
import assert from "node:assert/strict";
import {createRoutingEngine} from "../engine/routing/earliest-arrival.mjs";

const stop=(stationId,arrival,departure=arrival,platformId="p",canBoard=true,canAlight=true)=>({stationId,arrival,departure,platformId,canBoard,canAlight});
const input={
 horizon:24,stations:["A","B","C","D","E"],
 buffers:{initial:0,walk:2,samePlatform:1,differentPlatform:3},
 trips:[
  {tripId:"t",serviceId:"s",stops:[stop("A",1,2),stop("B",6,8),stop("C",11,11,"q",false,false),stop("D",15)]},
  {tripId:"u",serviceId:"s",stops:[stop("B",9,9,"q"),stop("E",12)]},
  {tripId:"v",serviceId:"s",stops:[stop("B",12,12,"q"),stop("E",15)]},
  {tripId:"w",serviceId:"s",stops:[stop("D",17),stop("E",20)]}
 ],
 walks:[{linkId:"ab",fromStationId:"A",toStationId:"B",duration:4},{linkId:"bd",fromStationId:"B",toStationId:"D",duration:5},{linkId:"de",fromStationId:"D",toStationId:"E",duration:3}]
};
const on=(mode,stopIndex,walkTotal=0,tripId="t")=>({mode,tripId,stopIndex,walkStreak:0,walkTotal});
const off=(stationId,kind,arrivedAt,walkStreak=0,walkTotal=0,platformId)=>({mode:"off",stationId,context:{kind,arrivedAt,...(platformId===undefined?{}:{platformId})},walkStreak,walkTotal});
const walk=(remaining,walkStreak,walkTotal,linkId="ab")=>({mode:"walk",linkId,remaining,walkStreak,walkTotal});
const q=(start,startTime,destination,limits={})=>({start,startTime,destination,...limits});

// Enumerate all legal first Off events independently, then whole rides.
// Exact-state dedup only; no heap or Pareto pruning.
function reference(input,q){
 const end=q.deadline??input.horizon,S=q.maxWalkStreak??Infinity,W=q.maxWalkTotal??Infinity,x=q.start;
 const stack=[],seen=new Set();let best=null;
 const add=(station,t,kind,platform,s,w,ready=t)=>{
  if(t<=end&&s<=S&&w<=W)stack.push({station,t,kind,platform,s,w,ready});
 };
 if(x.mode==="off")add(x.stationId,q.startTime,x.context.kind,x.context.platformId,x.walkStreak,x.walkTotal,x.context.arrivedAt);
 else if(x.mode==="walk"){
  const l=input.walks.find(l=>l.linkId===x.linkId);
  add(l.toStationId,q.startTime+x.remaining,"walk",undefined,x.walkStreak,x.walkTotal+x.remaining);
 }else{
  const tr=input.trips.find(t=>t.tripId===x.tripId);
  for(let j=x.stopIndex+(x.mode==="on-segment"?1:0);j<tr.stops.length;j++){
   const e=tr.stops[j];
   if(e.canAlight)add(e.stationId,Math.max(q.startTime,e.arrival),"alight",e.platformId,0,x.walkTotal);
  }
 }
 while(stack.length){
  const a=stack.pop(),key=JSON.stringify(a);
  if(seen.has(key))continue;
  seen.add(key);
  if(a.station===q.destination){best=best===null?a.t:Math.min(best,a.t);continue}
  for(const l of input.walks)if(l.fromStationId===a.station)add(l.toStationId,a.t+l.duration,"walk",undefined,a.s+1,a.w+l.duration);
  for(const tr of input.trips)for(let i=0;i<tr.stops.length-1;i++){
   const e=tr.stops[i];
   if(e.stationId!==a.station||!e.canBoard)continue;
   const b=a.kind==="initial"?input.buffers.initial:a.kind==="walk"?input.buffers.walk:a.platform===e.platformId?input.buffers.samePlatform:input.buffers.differentPlatform;
   if(e.departure<a.t||e.departure<a.ready+b)continue;
   for(const n of tr.stops.slice(i+1))if(n.canAlight)add(n.stationId,n.arrival,"alight",n.platformId,0,a.w);
  }
 }
 return best;
}

function replay(input,q,r){
 if(r===null)return;
 const x=q.start;
 let t=q.startTime,s=x.walkStreak,w=x.walkTotal,station=x.stationId,kind=x.context?.kind,platform=x.context?.platformId,ready=x.context?.arrivedAt??t;
 let tr=x.mode.startsWith("on-")?input.trips.find(a=>a.tripId===x.tripId):null,index=x.stopIndex;
 let running=x.mode==="on-segment",walkingNow=x.mode==="walk";
 if(tr)station=tr.stops[index].stationId;
 let wait=0,ride=0,walked=0,buffer=0,boards=0;
 for(const a of r.actions){
  assert.equal(a.start,t);
  if(a.kind==="resume-ride"){
   assert.equal(running,true);assert.equal(a.tripId,tr.tripId);assert.equal(a.serviceId,tr.serviceId);
   assert.equal(a.fromIndex,index);assert.equal(a.toIndex,index+1);assert.equal(a.from,station);
   index++;station=tr.stops[index].stationId;
   assert.equal(a.to,station);assert.equal(a.end,tr.stops[index].arrival);
   ride+=a.end-t;running=false;
  }else if(a.kind==="resume-walk"){
   assert.equal(walkingNow,true);assert.equal(a.linkId,x.linkId);
   const l=input.walks.find(l=>l.linkId===a.linkId);
   assert.equal(a.from,l.fromStationId);assert.equal(a.to,l.toStationId);assert.equal(a.end-t,x.remaining);
   station=l.toStationId;kind="walk";platform=undefined;ready=a.end;w+=x.remaining;walked+=x.remaining;walkingNow=false;
  }else if(a.kind==="board"){
   assert.equal(tr,null);assert.equal(walkingNow,false);
   tr=input.trips.find(x=>x.tripId===a.tripId);assert.equal(a.serviceId,tr.serviceId);
   const e=tr.stops[a.fromIndex],n=tr.stops[a.toIndex];
   assert.equal(e.canBoard,true);assert.equal(e.stationId,station);assert.equal(a.from,station);
   assert.equal(a.toIndex,a.fromIndex+1);assert.equal(a.departure,e.departure);assert.equal(a.end,n.arrival);
   const b=kind==="initial"?input.buffers.initial:kind==="walk"?input.buffers.walk:platform===e.platformId?input.buffers.samePlatform:input.buffers.differentPlatform;
   assert.equal(a.requiredBuffer,Math.max(0,b-(t-ready)));assert.equal(a.departure>=t&&a.departure>=ready+b,true);
   wait+=a.departure-t;buffer+=a.requiredBuffer;ride+=a.end-a.departure;boards++;s=0;index=a.toIndex;station=n.stationId;assert.equal(a.to,station);
  }else if(a.kind==="continue"){
   assert.equal(running,false);assert.equal(a.tripId,tr.tripId);assert.equal(a.fromIndex,index);assert.equal(a.toIndex,index+1);
   assert.equal(a.from,station);assert.equal(a.departure,tr.stops[index].departure);index++;station=tr.stops[index].stationId;
   assert.equal(a.to,station);assert.equal(a.end,tr.stops[index].arrival);ride+=a.end-t;
  }else if(a.kind==="alight"){
   assert.equal(running,false);assert.equal(a.tripId,tr.tripId);assert.equal(a.stopIndex,index);
   const e=tr.stops[index];assert.equal(e.canAlight,true);assert.equal(a.station,station);assert.equal(a.platform,e.platformId);assert.equal(a.end,t);
   assert.equal(e.arrival<=t&&t<=e.departure,true);
   tr=null;index=null;kind="alight";platform=e.platformId;ready=t;
  }else if(a.kind==="walk"){
   assert.equal(tr,null);assert.equal(walkingNow,false);
   const l=input.walks.find(l=>l.linkId===a.linkId);assert.equal(l.fromStationId,station);assert.equal(a.from,station);assert.equal(a.to,l.toStationId);assert.equal(a.end-t,l.duration);
   station=l.toStationId;kind="walk";platform=undefined;ready=a.end;s++;w+=l.duration;walked+=l.duration;
  }else throw Error("unknown action");
  t=a.end;assert.equal(s<=(q.maxWalkStreak??Infinity)&&w<=(q.maxWalkTotal??Infinity),true);
 }
 assert.equal(tr,null);assert.equal(walkingNow,false);assert.equal(station,q.destination);assert.equal(t,r.arrivalTime);
 assert.equal(t<=(q.deadline??input.horizon),true);assert.equal(r.elapsedSeconds,t-q.startTime);assert.equal(wait+ride+walked,r.elapsedSeconds);
 assert.equal(r.finalWalkStreak,s);assert.equal(r.finalWalkTotal,w);
 assert.deepEqual(r.metrics,{waitSeconds:wait,requiredBufferSeconds:buffer,rideSeconds:ride,walkSeconds:walked,boardings:boards,transfers:Math.max(0,boards-(x.mode.startsWith("on-")?0:1))});
}
const fixtures=[
 ["running cannot alight at previous station",q(on("on-segment",0),4,"A"),null],
 ["running arrives and alights",q(on("on-segment",0),4,"B"),6],
 ["forbidden alight cannot reach destination",q(on("on-segment",0),4,"C"),null],
 ["dwell alight immediately",q(on("on-stop",1),7,"B"),7],
 ["dwell continue without new boarding",q(on("on-stop",1),7,"D",{maxWalkTotal:0}),15],
 ["committed departure cannot alight at old stop",q(on("on-segment",1),8,"B"),null],
 ["terminal alight",q(on("on-stop",3),15,"D"),15],
 ["exact deadline",q(on("on-segment",0),4,"B",{deadline:6}),6],
 ["deadline before arrival",q(on("on-segment",0),4,"B",{deadline:5}),null],
 ["walk cannot return to prior endpoint",q(walk(2,1,2),4,"A"),null],
 ["walk finishes remaining duration",q(walk(2,1,2),4,"B"),6],
 ["walk streak counted once",q(walk(2,1,2),4,"B",{maxWalkStreak:1,maxWalkTotal:4}),6],
 ["walk total cap blocks forced completion",q(walk(2,1,2),4,"B",{maxWalkTotal:3}),null],
 ["walk deadline before endpoint",q(walk(2,1,2),4,"B",{deadline:5}),null],
 ["walking streak prevents next walk",q(walk(2,1,2),4,"D",{maxWalkStreak:1}),15],
 ["rail resets streak, not total",q(walk(2,1,2),4,"E",{maxWalkStreak:1,maxWalkTotal:4}),12],
 ["previously waited for transfer",q(off("B","alight",6,0,2,"q"),9,"E",{maxWalkTotal:2}),12],
 ["fresh transfer misses early departure",q(off("B","alight",9,0,2,"p"),9,"E",{maxWalkTotal:2}),15],
 ["walk arrival buffer partly elapsed",q(off("B","walk",7,1,3),8,"E",{maxWalkTotal:3}),12],
 ["current Off station elapsed zero",q(off("B","walk",7,1,3),8,"B"),8],
 ["already above cap",q(off("B","walk",7,1,3),8,"B",{maxWalkTotal:2}),null],
 ["previous walking total persists",q(on("on-stop",1,3),7,"E",{maxWalkTotal:3}),15],
 ["initial train counts for onward transfer",q(on("on-stop",1),6,"E",{maxWalkTotal:0}),12],
 ["walk starts committed at zero elapsed",q(walk(4,1,0),0,"B"),4]
];
for(const [name,query,expected] of fixtures)test(name,()=>{
 const r=createRoutingEngine(input).earliestArrival(query);
 assert.equal(r?.arrivalTime??null,expected);
 assert.equal(reference(input,query),expected);replay(input,query,r);
});
test("suffix-only metrics",()=>{
 const a=createRoutingEngine(input).earliestArrival(q(on("on-segment",0,2),4,"B"));
 assert.equal(a.metrics.rideSeconds,2);assert.equal(a.metrics.boardings,0);assert.equal(a.finalWalkTotal,2);
 const b=createRoutingEngine(input).earliestArrival(q(walk(2,1,2),4,"B"));
 assert.equal(b.metrics.walkSeconds,2);assert.equal(b.finalWalkTotal,4);assert.equal(b.finalWalkStreak,1);
 const c=createRoutingEngine(input).earliestArrival(q(on("on-stop",1),6,"E",{maxWalkTotal:0}));
 assert.equal(c.metrics.transfers,1);assert.equal(c.metrics.boardings,1);
});
test("start classes, deadlines, caps and destinations match independent enumeration",()=>{
 const starts=[];
 for(const tr of input.trips)for(let i=0;i<tr.stops.length;i++){
  const e=tr.stops[i];
  for(const t of new Set([e.arrival,e.departure]))starts.push([on("on-stop",i,0,tr.tripId),t]);
  if(i+1<tr.stops.length)for(const t of new Set([e.departure,tr.stops[i+1].arrival-1]))starts.push([on("on-segment",i,0,tr.tripId),t]);
 }
 for(const l of input.walks)for(const rem of [1,l.duration]){
  const t=l.duration-rem;starts.push([walk(rem,1,t,l.linkId),t]);
 }
 for(const station of input.stations)for(const ctx of [off(station,"initial",0),off(station,"walk",4,1,2),off(station,"alight",4,0,2,"p"),off(station,"alight",4,0,2,"q")])starts.push([ctx,8]);
 const engine=createRoutingEngine(input);
 const reversed=createRoutingEngine({...input,stations:[...input.stations].reverse(),trips:[...input.trips].reverse(),walks:[...input.walks].reverse()});
 let n=0;
 for(const [start,t] of starts)for(const destination of input.stations)for(const deadline of [t,Math.min(input.horizon,t+4),input.horizon])for(const caps of [{},{maxWalkStreak:1},{maxWalkTotal:4},{maxWalkStreak:0,maxWalkTotal:0}]){
  const query=q(start,t,destination,{deadline,...caps}),r=engine.earliestArrival(query);
  assert.equal(r?.arrivalTime??null,reference(input,query),JSON.stringify(query));
  assert.deepEqual(reversed.earliestArrival(query),r);
  replay(input,query,r);n++;
 }
 assert.equal(n,3000);
});
test("invalid or ambiguous start rejected",()=>{
 const engine=createRoutingEngine(input);
 for(const query of [
 q(on("on-stop",1),9,"E"),q(on("on-segment",0),6,"E"),q(on("on-segment",3),15,"E"),
 q(on("on-stop",0,0,"missing"),2,"E"),q({...on("on-stop",1),walkStreak:1},6,"E"),
 q(walk(0,1,4),4,"B"),q(walk(5,1,0),0,"B"),q(walk(2,0,2),4,"B"),q(walk(2,1,1),4,"B"),q(walk(2,1,5),4,"B"),q(walk(2,3,2),4,"B"),
 q(off("B","alight",9,0,0,"p"),8,"E"),q(off("B","alight",7,0,0),8,"E"),q(off("B","walk",7,0,0),8,"E"),q(off("B","initial",7,1,2),8,"E"),q(off("Z","initial",7),8,"E"),
 {...q(off("B","initial",0),8,"E"),origin:"A"},q({...on("on-stop",1),extra:1},6,"E")
 ])assert.throws(()=>engine.earliestArrival(query),TypeError);
});
test("sparse arrays rejected",()=>{
 for(const mutate of [x=>delete x.stations[1],x=>delete x.trips[1],x=>delete x.walks[1],x=>delete x.trips[0].stops[1]]){
  const x=structuredClone(input);mutate(x);assert.throws(()=>createRoutingEngine(x),TypeError);
 }
});
test("forced walking beyond safe-integer horizon is unreachable",()=>{
 const H=Number.MAX_SAFE_INTEGER;
 const engine=createRoutingEngine({horizon:H,stations:["A","B"],buffers:input.buffers,trips:[],walks:[{linkId:"ab",fromStationId:"A",toStationId:"B",duration:4}]});
 assert.equal(engine.earliestArrival(q(walk(2,1,2),H-1,"B")),null);
});

test("running history must fit before departure, independently of caps or deadline",()=>{
 const engine=createRoutingEngine(input);
 // A departs at 2, B arrives at 6, query starts at 4.
 const valid=q(on("on-segment",0,2),4,"B");
 const r=engine.earliestArrival(valid);
 assert.equal(r.arrivalTime,6);
 assert.equal(r.finalWalkTotal,2);
 replay(input,valid,r);
 assert.equal(engine.earliestArrival({...valid,maxWalkTotal:2}).arrivalTime,6);
 assert.equal(engine.earliestArrival({...valid,maxWalkTotal:1}),null);
 assert.equal(engine.earliestArrival({...valid,deadline:5}),null);
 for(const limits of [{},{maxWalkTotal:3},{maxWalkTotal:2},{maxWalkTotal:0},{deadline:5}]){
  assert.throws(()=>engine.earliestArrival(q(on("on-segment",0,3),4,"B",limits)),/invalid onboard walking history/);
 }
});
test("running history at exact departure, including a later segment",()=>{
 const engine=createRoutingEngine(input);
 const valid=q(on("on-segment",1,8),8,"D",{maxWalkTotal:8});
 const r=engine.earliestArrival(valid);
 assert.equal(r.arrivalTime,15);
 assert.equal(r.finalWalkTotal,8);
 replay(input,valid,r);
 // Just before C arrival, 9 seconds could fit within the query clock
 // but not before B departure at 8.
 assert.throws(()=>engine.earliestArrival(q(on("on-segment",1,9),10,"D")),/invalid onboard walking history/);
});
test("on-stop may represent boarding during dwell, not necessarily before arrival",()=>{
 const engine=createRoutingEngine(input);
 // B arrival 6, departure 8, boardable; at t=7 walking history 7
 // is not ruled out by the necessary clock bounds alone.
 const valid=q(on("on-stop",1,7),7,"D",{maxWalkTotal:7});
 const r=engine.earliestArrival(valid);
 assert.equal(r.arrivalTime,15);
 assert.equal(r.finalWalkTotal,7);
 replay(input,valid,r);
 assert.equal(engine.earliestArrival({...valid,maxWalkTotal:6}),null);
 assert.throws(()=>engine.earliestArrival(q(on("on-stop",1,8),7,"D")),TypeError);
});
