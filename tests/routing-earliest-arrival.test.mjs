import test from "node:test";
import assert from "node:assert/strict";
import {createRoutingEngine} from "../engine/routing/earliest-arrival.mjs";

function referenceArrival(input,q){
 // Independent finite enumeration of entire board-to-alight rides.
 // Exact-state deduplication only: no Pareto pruning or onboard state.
 const end=q.deadline??input.horizon,stack=[{station:q.origin,t:q.startTime,kind:"initial",platform:null,s:0,w:0}],seen=new Set();let best=null;
 while(stack.length){
  const a=stack.pop();if(a.t>end)continue;
  const k=JSON.stringify([a.station,a.t,a.kind,a.platform,a.s,a.w]);if(seen.has(k))continue;seen.add(k);
  if(a.station===q.destination){best=best===null?a.t:Math.min(best,a.t);continue}
  for(const l of input.walks)if(l.fromStationId===a.station&&a.t+l.duration<=end&&a.s+1<=(q.maxWalkStreak??Infinity)&&a.w+l.duration<=(q.maxWalkTotal??Infinity))stack.push({station:l.toStationId,t:a.t+l.duration,kind:"walk",platform:null,s:a.s+1,w:a.w+l.duration});
  for(const tr of input.trips)for(let i=0;i<tr.stops.length-1;i++){
   const s=tr.stops[i];if(s.stationId!==a.station||!s.canBoard)continue;
   const b=a.kind==="initial"?input.buffers.initial:a.kind==="walk"?input.buffers.walk:a.platform===s.platformId?input.buffers.samePlatform:input.buffers.differentPlatform;
   if(s.departure<a.t+b)continue;
   for(let j=i+1;j<tr.stops.length;j++){const e=tr.stops[j];if(e.canAlight&&e.arrival<=end)stack.push({station:e.stationId,t:e.arrival,kind:"alight",platform:e.platformId,s:0,w:a.w})}
  }
 }
 return best;
}

function makeFixtures(){
 const stop=(stationId,arrival,departure=arrival,platformId="p",canBoard=true,canAlight=true)=>({stationId,arrival,departure,platformId,canBoard,canAlight});
 const trip=(tripId,stops,serviceId="s")=>({tripId,serviceId,stops});
 const walk=(linkId,fromStationId,toStationId,duration)=>({linkId,fromStationId,toStationId,duration});
 const model=(trips,walks=[],buffers={initial:0,walk:2,samePlatform:1,differentPlatform:3},horizon=25)=>({horizon,stations:["A","B","C","D","E"],trips,walks,buffers});
 const q=(origin="A",destination="C",startTime=0,extra={})=>({origin,destination,startTime,...extra});
 const main=trip("long",[stop("A",0),stop("B",4,5),stop("C",9)]);
 const longOtherPlatform=trip("long",[stop("A",0),stop("B",4,5,"q"),stop("C",9)]);
 const short=trip("short",[stop("A",2),stop("B",4)]);
 const ab=trip("ab",[stop("A",0),stop("B",4)]);
 const bc=(name,depart,platform="p")=>trip(name,[stop("B",depart,depart,platform),stop("C",depart+2,depart+2,platform)]);
 const zero={initial:0,walk:0,samePlatform:0,differentPlatform:0};
 const f=[
 ["same trip dwell",model([main]),q(),9],
 ["different platform misses connection",model([ab,bc("early",5,"q"),bc("late",15,"q")]),q(),17],
 ["same platform catches equality",model([ab,bc("early",5)]),q(),7],
 ["same service distinct trip needs boarding",model([ab,bc("early",4),bc("late",16)]),q(),18],
 ["non-alighting stop not a destination",model([trip("x",[stop("A",0),stop("B",4,5,"p",true,false),stop("C",9)])]),q("A","B"),null],
 ["non-boarding stop cannot start ride",model([trip("x",[stop("A",0),stop("B",4,5,"p",false,true),stop("C",9)])]),q("B","C"),null],
 ["walking arrival needs buffer",model([bc("early",5),bc("late",15)],[walk("ab","A","B",4)]),q(),17],
 ["deadline equality",model([main]),q("A","C",0,{deadline:9}),9],
 ["boarding before deadline insufficient",model([main]),q("A","C",0,{deadline:8}),null],
 ["unreachable deadline",model([]),q("A","C",0,{deadline:8}),null],
 ["missed last train",model([main]),q("A","C",1),null],
 ["parallel services missed connection",model([longOtherPlatform,short,bc("early",5,"q")]),q("A","C",1),null],
 ["parallel services later connection",model([longOtherPlatform,short,bc("early",5,"q"),bc("late",17,"q")]),q("A","C",1),19],
 ["consecutive walks allowed",model([],[walk("ab","A","B",3),walk("bc","B","C",4)]),q(),7],
 ["walk streak limit",model([],[walk("ab","A","B",3),walk("bc","B","C",4)]),q("A","C",0,{maxWalkStreak:1}),null],
 ["walk total exact bound",model([],[walk("ab","A","B",3),walk("bc","B","C",4)]),q("A","C",0,{maxWalkTotal:7}),7],
 ["walk total exceeded",model([],[walk("ab","A","B",3),walk("bc","B","C",4)]),q("A","C",0,{maxWalkTotal:6}),null],
 ["boarding resets streak not total",model([trip("bc",[stop("B",4),stop("C",6)])],[walk("ab","A","B",2),walk("cd","C","D",2)]),q("A","D",0,{maxWalkStreak:1,maxWalkTotal:4}),8],
 ["total persists after boarding",model([trip("bc",[stop("B",4),stop("C",6)])],[walk("ab","A","B",2),walk("cd","C","D",2)]),q("A","D",0,{maxWalkStreak:1,maxWalkTotal:3}),null],
 ["same-home time and total tradeoff",model([trip("fast",[stop("D",2),stop("B",3)]),trip("slow",[stop("A",4),stop("B",5)])],[walk("ad","A","D",2),walk("bc","B","C",3)],zero),q("A","C",0,{maxWalkTotal:3}),8],
 ["same-context time/streak Pareto tradeoff",model([],[walk("ab","A","B",4),walk("ad","A","D",1),walk("db","D","B",1),walk("bc","B","C",2)],zero),q("A","C",0,{maxWalkStreak:2}),6],
 ["same-time distinct histories",model([],[walk("ab","A","B",2),walk("ad","A","D",1),walk("db","D","B",1),walk("bc","B","C",2)],zero),q("A","C",0,{maxWalkStreak:2}),4],
 ["later different platform label catches train",model([trip("a",[stop("A",0),stop("B",4,4,"q")]),trip("b",[stop("A",1),stop("B",5)]),bc("early",6)]),q(),8],
 ["zero-buffer transfer without cycle",model([ab,bc("early",4)],[],zero),q(),6],
 ["terminal board forbidden",model([ab],[],zero),q("B","A",4),null],
 ["reverse requires new trip",model([ab,trip("reverse",[stop("B",4),stop("A",6)])],[],zero),q("B","A",4),6],
 ["horizon inclusive",model([trip("x",[stop("A",0),stop("C",25)])]),q(),25],
 ["initial destination at horizon",model([]),q("A","A",25),25],
 ["other destination at horizon",model([]),q("A","C",25),null],
 ["zero walking caps allow rail",model([main]),q("A","C",0,{maxWalkStreak:0,maxWalkTotal:0}),9],
 ["same-home distinct trips equivalent",model([ab,trip("ab2",[stop("A",1),stop("B",5)]),bc("early",6)]),q(),8],
 ["terminal cannot alight",model([trip("x",[stop("A",0),stop("C",5,5,"p",true,false)])]),q(),null]
 ];
 return {f,stop,trip,walk,model,q,zero};
}

function validateJourney(input,q,r){
 if(r===null)return;
 const assert=(v,m)=>{if(!v)throw Error(m)};
 let station=q.origin,t=q.startTime,tripId=null,index=null,context="initial",platform=null,s=0,w=0,wait=0,buffer=0,ride=0,boards=0;
 for(const a of r.actions){
  assert(a.start===t,"action time continuity");
  if(a.kind==="walk"){
   const l=input.walks.find(x=>x.linkId===a.linkId);
   assert(tripId===null&&l&&l.fromStationId===station&&a.from===station&&a.to===l.toStationId&&a.end===t+l.duration,"walk invalid");station=l.toStationId;context="walk";platform=null;s++;w+=l.duration;
   assert(s<=(q.maxWalkStreak??Infinity)&&w<=(q.maxWalkTotal??Infinity),"walk limit");
  }else if(a.kind==="board"){
   const tr=input.trips.find(x=>x.tripId===a.tripId),from=tr?.stops[a.fromIndex],to=tr?.stops[a.toIndex];
   const b=context==="initial"?input.buffers.initial:context==="walk"?input.buffers.walk:platform===from?.platformId?input.buffers.samePlatform:input.buffers.differentPlatform;
   assert(tripId===null&&from?.canBoard&&from.stationId===station&&a.from===station&&a.to===to?.stationId&&a.toIndex===a.fromIndex+1&&a.departure===from.departure&&a.departure-t>=b&&a.requiredBuffer===b&&a.serviceId===tr.serviceId&&a.end===to.arrival,"board invalid");
   tripId=tr.tripId;index=a.toIndex;station=to.stationId;s=0;boards++;wait+=a.departure-t;buffer+=b;ride+=a.end-a.departure;
  }else if(a.kind==="continue"){
   const tr=input.trips.find(x=>x.tripId===tripId),from=tr?.stops[index],to=tr?.stops[index+1];
   assert(tr&&a.tripId===tripId&&a.fromIndex===index&&a.toIndex===index+1&&a.from===station&&a.to===to?.stationId&&a.departure===from.departure&&a.end===to.arrival,"continue invalid");index++;station=to.stationId;ride+=a.end-t;
  }else if(a.kind==="alight"){
   const tr=input.trips.find(x=>x.tripId===tripId),stop=tr?.stops[index];
   assert(stop?.canAlight&&a.tripId===tripId&&a.stopIndex===index&&a.station===station&&a.platform===stop.platformId&&a.end===t,"alight invalid");tripId=null;index=null;context="alight";platform=stop.platformId;
  }else throw Error("unknown action");
  t=a.end;
 }
 assert(tripId===null&&station===q.destination&&t===r.arrivalTime&&t<=(q.deadline??input.horizon),"destination mismatch");
 assert(r.elapsedSeconds===t-q.startTime&&wait+ride+w===r.elapsedSeconds,"elapsed mismatch");
 assert(r.finalWalkStreak===s&&r.finalWalkTotal===w,"final walking history");
 const m=r.metrics;assert(m.waitSeconds===wait&&m.requiredBufferSeconds===buffer&&m.rideSeconds===ride&&m.walkSeconds===w&&m.boardings===boards&&m.transfers===Math.max(0,boards-1),"metric mismatch");
}

function generatedCases(){
 let seed=0x197e38;const rand=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return (seed>>>8)%n};
 const cases=[],stations=["A","B","C","D"];
 for(let k=0;k<12;k++){
  const horizon=12,trips=[],walks=[];
  for(let i=0;i<5;i++){
   const order=[...stations];for(let j=order.length-1;j>0;j--){const a=rand(j+1);[order[a],order[j]]=[order[j],order[a]]}
   let t=rand(5);const stops=[];for(const stationId of order.slice(0,2+rand(3))){const arrival=t,departure=t+rand(2);if(departure>horizon)break;stops.push({stationId,arrival,departure,platformId:"p"+rand(2),canBoard:rand(5)!==0,canAlight:rand(5)!==0});t=departure+1+rand(3)}
   if(stops.length>=2)trips.push({tripId:"t"+i,serviceId:"s"+(i%2),stops});
  }
  for(const a of stations)for(const b of stations)if(a!==b&&rand(3)===0)walks.push({linkId:a+b,fromStationId:a,toStationId:b,duration:1+rand(4)});
  const input={horizon,stations,trips,walks,buffers:{initial:rand(2),walk:rand(3),samePlatform:rand(2),differentPlatform:rand(4)}};
  for(const origin of stations)for(const destination of stations)for(const startTime of [0,3,7,12])for(const limits of [{},{maxWalkStreak:1},{maxWalkTotal:4},{maxWalkStreak:2,maxWalkTotal:5}])cases.push([input,{origin,destination,startTime,...limits}]);
 }
 return cases;
}

const {f,model,trip,stop,walk,q}=makeFixtures();
for(const [name,input,query,expected] of f)test(name,()=>{const result=createRoutingEngine(input).earliestArrival(query);assert.equal(result?.arrivalTime??null,expected);assert.equal(referenceArrival(input,query),expected);validateJourney(input,query,result);});
test("all-destination arrival times match independent per-station enumeration",()=>{
 for(const [name,input,{destination,...query}] of f){
  const engine=createRoutingEngine(input);
  const arrivals=engine.earliestArrivals(query,input.stations);
  for(const station of input.stations)
   assert.equal(arrivals.get(station)??null,referenceArrival(input,{...query,destination:station}),name+" "+station);
  assert.throws(()=>engine.earliestArrivals(query,[destination,destination]),TypeError);
 }
});
test("3072 deterministic ordered-pair and time/cap comparisons against independent reference",()=>{let count=0;for(const [input,query] of generatedCases()){const r=createRoutingEngine(input).earliestArrival(query);assert.equal(r?.arrivalTime??null,referenceArrival(input,query),JSON.stringify({input,query}));validateJourney(input,query,r);const reversed={...input,trips:[...input.trips].reverse(),walks:[...input.walks].reverse(),stations:[...input.stations].reverse()};assert.deepEqual(createRoutingEngine(reversed).earliestArrival(query),r);count++;}assert.equal(count,3072);});
test("invalid queries and unsupported initial modes",()=>{const e=createRoutingEngine(model([]));for(const query of [q("A","C",26),q("A","C",-1),q("A","C",0.5),q("Z","C"),q("A","C",3,{deadline:2}),q("A","C",0,{deadline:26}),q("A","C",0,{maxWalkStreak:-1}),q("A","C",0,{maxWalkTotal:0.5}),q("A","C",0,{mode:"on"}),q("A","C",0,{mode:"walk"})])assert.throws(()=>e.earliestArrival(query),TypeError);});
test("invalid graph records",()=>{const good=()=>model([trip("a",[stop("A",0),stop("B",4)])],[walk("ab","A","B",1)]);const mutations=[x=>x.horizon=-1,x=>x.stations.push("A"),x=>x.trips.push(x.trips[0]),x=>x.trips[0].stops.pop(),x=>x.trips[0].stops[1].stationId="A",x=>x.trips[0].stops[1].stationId="Z",x=>x.trips[0].stops[1].arrival=0,x=>x.trips[0].stops[1].departure=3,x=>x.trips[0].stops[1].departure=26,x=>x.trips[0].stops[0].canBoard=1,x=>x.walks[0].duration=0,x=>x.walks[0].toStationId="Z",x=>x.walks.push(x.walks[0]),x=>x.buffers.initial=-1];for(const mutate of mutations){const input=good();mutate(input);assert.throws(()=>createRoutingEngine(input),TypeError);}});
test("snapshot isolation and repeated queries",()=>{const input=model([trip("ab",[stop("A",0),stop("C",4)])]);const engine=createRoutingEngine(input);const r=engine.earliestArrival(q());input.trips[0].stops[1].arrival=20;input.buffers.initial=100;r.actions[0].end=100;assert.equal(engine.earliestArrival(q()).arrivalTime,4);assert.equal(engine.earliestArrival(q()).actions[0].end,4);});
test("safe integer horizon does not overflow buffer or walk arithmetic",()=>{const H=Number.MAX_SAFE_INTEGER;const input=model([trip("a",[stop("A",H-1),stop("C",H)])],[walk("ac","A","C",2)],{initial:2,walk:0,samePlatform:0,differentPlatform:0},H);assert.equal(createRoutingEngine(input).earliestArrival(q("A","C",H-1)),null);});
