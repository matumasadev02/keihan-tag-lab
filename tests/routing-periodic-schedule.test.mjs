import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {loadGraph} from "../scripts/validate-graph.mjs";
import {createRoutingEngine} from "../engine/routing/earliest-arrival.mjs";
import {compilePeriodicDirections,generatePeriodicSchedule} from "../engine/routing/periodic-schedule.mjs";

const graph=loadGraph();
const hankyu=JSON.parse(readFileSync(new URL("../data/keihan-3way/hankyu-service-patterns.json",import.meta.url),"utf8"));
const buffers={initial:0,walk:120,samePlatform:60,differentPlatform:180};
const opts={horizon:23400,firstDeparture:0,lastDeparture:23400,dwellSeconds:20,seed:20261202,buffers};
const build=(o={})=>generatePeriodicSchedule(graph,hankyu,{...opts,...o});
const clone=x=>JSON.parse(JSON.stringify(x));
const schedule=build();
const {input,manifest}=schedule;

test("every graph service becomes two ordered directions, retaining edge times and Hankyu physical stop lists",()=>{
 const d=compilePeriodicDirections(graph,hankyu);
 const expectedServices=new Set(graph.railEdges.map(e=>JSON.stringify(e.serviceId===undefined?[e.company,e.company==="keihan"&&["kh_main","kh_oto"].includes(e.line)?"kh_main_oto":e.line,e.grade]:["explicit",e.serviceId])));
 assert.equal(d.length,expectedServices.size*2);
 assert.equal(new Set(d.map(x=>x.serviceId)).size,expectedServices.size);
 assert.equal(d.reduce((n,x)=>n+x.segments.length,0),graph.railEdges.length*2);
 const seen=new Set();
 for(const x of d){
  assert.equal(x.segments.length,x.boardStops.length-1);
  assert.equal(new Set(x.boardStops).size,x.boardStops.length);
  for(const [i,s] of x.segments.entries()){
   assert.equal(s.fromStationId,x.boardStops[i]);assert.equal(s.toStationId,x.boardStops[i+1]);
   const candidates=graph.railEdges.filter(e=>e.company===x.company&&e.grade===x.grade&&e.line===s.line&&(e.serviceId??null)===x.sourceServiceId&&((e.fromStationId===s.fromStationId&&e.toStationId===s.toStationId)||(e.toStationId===s.fromStationId&&e.fromStationId===s.toStationId)));
   assert.equal(candidates.length,1);assert.equal(s.travelSeconds,candidates[0].travelMinutes*60);assert.equal(x.headwaySeconds,candidates[0].headwayMinutes*60);
   seen.add(JSON.stringify([x.key,s.fromStationId,s.toStationId]));
  }
 }
 assert.equal(seen.size,graph.railEdges.length*2);
 for(const p of hankyu.patterns)for(const dir of p.directions){
  const x=d.find(a=>a.sourceServiceId===p.serviceId&&a.directionId===dir.directionId);
  assert.deepEqual(x.physicalStops,dir.physicalStops);assert.deepEqual(x.boardStops,dir.boardStops);
 }
 assert.equal(d.filter(x=>x.physicalStops!==null).length,hankyu.patterns.length*2);
 assert.equal(d.filter(x=>x.physicalScope==="board-projection-only").length,d.length-hankyu.patterns.length*2);
});
test("seed, graph order and full phase-vector replay yield identical timetable",()=>{
 assert.deepEqual(build(),schedule);
 const reversed={stations:[...graph.stations].reverse(),railEdges:[...graph.railEdges].reverse().map(e=>({...e,fromStationId:e.toStationId,toStationId:e.fromStationId})),walkEdges:[...graph.walkEdges].reverse()};
 assert.deepEqual(generatePeriodicSchedule(reversed,{...hankyu,patterns:[...hankyu.patterns].reverse()},opts),schedule);
 const {seed,...rest}=opts;
 const replay=generatePeriodicSchedule(graph,hankyu,{...rest,phases:[...manifest.phases].reverse()});
 assert.deepEqual(replay.input,input);assert.deepEqual(replay.manifest.phases,manifest.phases);
 assert.deepEqual(replay.manifest.tripMetadata,manifest.tripMetadata);
 assert.notDeepEqual(build({seed:opts.seed+1}).manifest.phases,manifest.phases);
});
test("all trips follow origin phase, strict event times, no invented board stops, and bounded clipping",()=>{
 const dirs=new Map(manifest.directions.map(d=>[d.key,d])),phases=new Map(manifest.phases.map(p=>[p.key,p.phaseSeconds]));
 const metadata=new Map(manifest.tripMetadata.map(m=>[m.tripId,m]));
 assert.equal(new Set(input.trips.map(t=>t.tripId)).size,input.trips.length);
 let clipped=0;
 for(const t of input.trips){
  const m=metadata.get(t.tripId),d=dirs.get(m.directionKey);
  assert.equal(m.originDeparture,t.stops[0].departure);assert.equal(m.originDeparture%d.headwaySeconds,phases.get(d.key));
  assert.equal(m.originDeparture>=opts.firstDeparture&&m.originDeparture<=opts.lastDeparture,true);
  assert.equal(t.serviceId,d.serviceId);assert.equal(t.stops[0].canAlight,false);assert.equal(t.stops.at(-1).canBoard,false);
  assert.deepEqual(t.stops.map(s=>s.stationId),d.boardStops.slice(0,t.stops.length));
  let offset=0;
  for(let i=0;i<t.stops.length;i++){
   const s=t.stops[i];assert.equal(s.arrival>=0&&s.departure<=opts.horizon&&s.arrival<=s.departure,true);
   assert.equal(s.canBoard,i<t.stops.length-1);assert.equal(s.canAlight,i>0);assert.equal(s.platformId,d.key);
   if(i){offset+=d.segments[i-1].travelSeconds;const dwell=i===d.segments.length?0:opts.dwellSeconds;
    assert.equal(s.arrival,m.originDeparture+offset-dwell);
    assert.equal(s.departure,Math.min(opts.horizon,m.originDeparture+offset));
    assert.equal(t.stops[i-1].departure<s.arrival,true);
   }
  }
  assert.equal(m.truncated,t.stops.length<d.boardStops.length);
  if(m.truncated){clipped++;const j=t.stops.length;const nextOffset=offset+d.segments[j-1].travelSeconds-(j===d.segments.length?0:opts.dwellSeconds);assert.equal(m.originDeparture+nextOffset>opts.horizon,true);}
 }
 assert.equal(clipped,manifest.counts.clipped);
 assert.equal(manifest.counts.candidates,input.trips.length+manifest.counts.dropped);
 assert.equal(input.walks.length,graph.walkEdges.length*2);
});
test("absolute phase and inclusive origin departure window; no hidden pre-window trains",()=>{
 const {seed,...rest}=opts;
 const phases=manifest.phases.map(p=>({...p,phaseSeconds:0}));
 const a=generatePeriodicSchedule(graph,hankyu,{...rest,horizon:6000,firstDeparture:1,lastDeparture:1200,phases});
 for(const d of a.manifest.directions){
  const actual=a.manifest.tripMetadata.filter(t=>t.directionKey===d.key).map(t=>t.originDeparture);
  const expected=[];
  for(let t=d.headwaySeconds;t<=1200;t+=d.headwaySeconds)if(t+d.segments[0].travelSeconds-(d.segments.length===1?0:opts.dwellSeconds)<=6000)expected.push(t);
  assert.deepEqual(actual,expected);
 }
 const b=generatePeriodicSchedule(graph,hankyu,{...rest,horizon:0,firstDeparture:0,lastDeparture:0,phases});
 assert.equal(b.input.trips.length,0);assert.equal(b.manifest.counts.dropped,b.manifest.directions.length);
 assert.equal(createRoutingEngine(b.input).earliestArrival({origin:"jr_osaka",destination:"jr_tenma",startTime:0}),null);
});
test("dwell allocation preserves end-to-end approximate duration, does not add dwell twice",()=>{
 const a=build({dwellSeconds:0}),b=build({dwellSeconds:30});
 const d=a.manifest.directions.find(x=>x.sourceServiceId==="hk_semi_express_umeda_kawaramachi"&&x.directionId==="outbound");
 const select=s=>s.input.trips.find(t=>t.stops[0].platformId===d.key&&t.stops.length===d.boardStops.length);
 const x=select(a),y=select(b);
 assert.equal(x.tripId,y.tripId);const duration=d.segments.reduce((n,s)=>n+s.travelSeconds,0);
 assert.equal(x.stops.at(-1).arrival-x.stops[0].departure,duration);
 assert.equal(y.stops.at(-1).arrival-y.stops[0].departure,duration);
 assert.equal(x.stops[1].arrival-y.stops[1].arrival,30);
 assert.equal(y.stops[1].departure-y.stops[1].arrival,30);
});
test("E1 integration: shared trips, rail and reverse walking, final horizon",()=>{
 const engine=createRoutingEngine(input);
 const q={origin:"jr_takatsuki",destination:"jr_kyoto",startTime:3600};
 const a=engine.earliestArrival(q),b=engine.earliestArrival(q);
 assert.ok(a);assert.deepEqual(a,b);assert.equal(a.metrics.waitSeconds+a.metrics.rideSeconds+a.metrics.walkSeconds,a.elapsedSeconds);
 const known=new Set(input.trips.map(t=>t.tripId));
 for(const step of a.actions.filter(x=>x.tripId))assert.ok(known.has(step.tripId));
 const reverse=engine.earliestArrival({origin:"jr_kyoto",destination:"jr_takatsuki",startTime:3600});assert.ok(reverse);
 assert.equal(engine.earliestArrival({...q,startTime:opts.horizon}),null);
 assert.equal(engine.earliestArrival({...q,startTime:opts.horizon,destination:q.origin}).elapsedSeconds,0);
 const t=input.trips.find(t=>t.stops.length>2&&t.stops[1].arrival>t.stops[0].departure);
 const ride=engine.earliestArrival({start:{mode:"on-segment",tripId:t.tripId,stopIndex:0,walkStreak:0,walkTotal:0},startTime:t.stops[0].departure,destination:t.stops[1].stationId,deadline:t.stops[1].arrival});
 assert.equal(ride.arrivalTime,t.stops[1].arrival);assert.equal(ride.actions[0].kind,"resume-ride");assert.equal(ride.metrics.boardings,0);
});
test("finite horizon retains a reachable intermediate prefix without creating a fake boarding opportunity",()=>{
 const d=manifest.directions.find(x=>x.sourceServiceId==="hk_semi_express_umeda_kawaramachi"&&x.directionId==="outbound");
 const {seed,...rest}=opts;
 const phases=manifest.phases.map(p=>({...p,phaseSeconds:0}));
 const horizon=d.segments[0].travelSeconds-opts.dwellSeconds;
 const x=generatePeriodicSchedule(graph,hankyu,{...rest,horizon,firstDeparture:0,lastDeparture:0,phases});
 const t=x.input.trips.find(t=>t.stops[0].platformId===d.key);
 assert.equal(t.stops.length,2);assert.equal(t.stops[1].arrival,horizon);assert.equal(t.stops[1].departure,horizon);assert.equal(t.stops[1].canBoard,false);assert.equal(t.stops[1].canAlight,true);
 const engine=createRoutingEngine(x.input);
 assert.equal(engine.earliestArrival({origin:d.boardStops[0],destination:d.boardStops[1],startTime:0,deadline:horizon}).arrivalTime,horizon);
});
test("reject mixed headways, inconsistent physical stops or projected durations",()=>{
 const a=clone(graph);const edge=a.railEdges.find(e=>e.serviceId==="hk_local_umeda_takatsuki");edge.headwayMinutes++;
 assert.throws(()=>compilePeriodicDirections(a,hankyu),/mixed headways/);
 const b=clone(hankyu);b.patterns[0].directions[0].physicalStops.shift();assert.throws(()=>compilePeriodicDirections(graph,b),/projection mismatch/);
 const c=clone(hankyu);c.patterns[0].projectedTravelMinutes[0]++;assert.throws(()=>compilePeriodicDirections(graph,c),/times mismatch/);
 const d=clone(hankyu);d.patterns.pop();assert.throws(()=>compilePeriodicDirections(graph,d),/missing\/inconsistent Hankyu/);
});
test("reject invalid config, missing/duplicate phases and excessive materialization",()=>{
 for(const o of [{horizon:-1},{firstDeparture:100,lastDeparture:99},{lastDeparture:opts.horizon+1},{dwellSeconds:120},{seed:-1},{seed:2**32},{buffers:{...buffers,initial:-1}},{phases:manifest.phases}])assert.throws(()=>build(o),TypeError);
 const {seed,...rest}=opts;
 const phases=manifest.phases;
 for(const p of [phases.slice(1),[...phases.slice(1),phases[1]],[{...phases[0],phaseSeconds:manifest.directions[0].headwaySeconds},...phases.slice(1)]])assert.throws(()=>generatePeriodicSchedule(graph,hankyu,{...rest,phases:p}),TypeError);
 assert.throws(()=>build({horizon:Number.MAX_SAFE_INTEGER,lastDeparture:Number.MAX_SAFE_INTEGER}),/too many candidate/);
});
