import {createRoutingEngine} from "../../engine/routing/earliest-arrival.mjs";
import {generatePeriodicSchedule} from "../../engine/routing/periodic-schedule.mjs";
import {restrictScenario} from "../routing-e3b/restrict.mjs";
import {refineKnownStops} from "./refine.mjs";
export function sensitivity(graph,hankyu,config,saved){
 const stationId="physical_hk_hk64",origin="hk_tenjinbashisuji6";
 const destinations=saved.results.find(r=>r.name==="ALL").result.changes.map(r=>r.destination);
 const cases=[];
 for(const seed of [20261202,20261203])for(const differentPlatform of [120,180,240,250,300]){
  const options={...saved.options,seed,buffers:{...saved.options.buffers,differentPlatform}};
  const s=generatePeriodicSchedule(graph,hankyu,options),q=restrictScenario(s,config,"ALL"),open=refineKnownStops(s,q,hankyu,true).input;
  const blocked={...open,trips:open.trips.map(t=>({...t,stops:t.stops.map(x=>x.stationId===stationId?{...x,canBoard:false,canAlight:false}:x)}))};
  const es=[q.input,blocked,open].map(createRoutingEngine);
  const rows=destinations.map(destination=>{
   const query={origin,destination,startTime:saved.startTime},routes=es.map(e=>e.earliestArrival(query)),values=routes.map(r=>r?.elapsedSeconds??null);
   if(values.some(v=>v===null)||values[2]>values[1]||values[1]>values[0])throw Error("unexpected monotonicity or reachability");
   const actions=routes[2].actions.filter(a=>(a.kind==="board"&&a.from===stationId)||(a.kind==="alight"&&a.station===stationId));
   return {destination,elapsedSeconds:values,hk64Actions:actions};
  });
  cases.push({seed,differentPlatform,rows});
 }
 return {stationId,origin,destinations,startTime:saved.startTime,variants:["baseline","HK64-closed","all-hidden-open"],cases};
}
