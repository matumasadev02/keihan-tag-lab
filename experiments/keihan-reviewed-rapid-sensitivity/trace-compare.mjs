import {createRoutingEngine} from "../../engine/routing/earliest-arrival.mjs";
import {restrictScenario} from "../routing-e3b/restrict.mjs";
import {makeReviewedScenario} from "./scenario.mjs";
export function compare(graph,hankyu,config,obs,evidence){
 const variants=["baseline","rapid3","reviewed"];
 const seeds=[20261202,20261203],starts=[3600,3900,4200];
 const pairs=[["kh_yodoyabashi","kh_hirakatashi"],["kh_hirakatashi","kh_yodoyabashi"],["kh_temmabashi","kh_kyobashi"],["kh_kyobashi","kh_temmabashi"],["kh_neyagawashi","kh_hirakatashi"],["kh_hirakatashi","kh_neyagawashi"]];
 const rows=[],contracts=[];
 for(const seed of seeds){
  const options={horizon:23400,firstDeparture:0,lastDeparture:23400,dwellSeconds:20,seed,buffers:{initial:0,walk:120,samePlatform:60,differentPlatform:180}};
  const scenarios=variants.map(v=>makeReviewedScenario(graph,hankyu,options,obs,evidence,v));
  const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  const base=scenarios[0];
  const other=d=>d.serviceId!==obs.serviceId;
  const untargeted=s=>{const keys=new Set(s.manifest.directions.filter(other).map(d=>d.key));const ids=new Set(s.manifest.tripMetadata.filter(m=>keys.has(m.directionKey)).map(m=>m.tripId));return {directions:s.manifest.directions.filter(other),metadata:s.manifest.tripMetadata.filter(m=>keys.has(m.directionKey)),trips:s.input.trips.filter(t=>ids.has(t.tripId))}};
  for(const s of scenarios.slice(1)){
   if(!eq(s.manifest.phases,base.manifest.phases)||!eq(untargeted(s),untargeted(base))||!eq(s.input.walks,base.input.walks)||!eq(s.input.buffers,base.input.buffers)||!eq(s.input.stations,base.input.stations))throw Error("non-target input changed");
  }
  contracts.push({seed,phaseAndOtherInputUnchanged:true,segments:scenarios.map(s=>s.manifest.directions.filter(d=>!other(d)).map(d=>({directionId:d.directionId,minutes:d.segments.map(x=>x.travelSeconds/60)})))});
  for(const name of ["RHK","ALL"]){
   const engines=scenarios.map(s=>createRoutingEngine(restrictScenario(s,config,name).input));
   for(const startTime of starts)for(const [origin,destination] of pairs){
    const journeys=engines.map(e=>e.earliestArrival({origin,destination,startTime}));
    const elapsed=journeys.map(j=>j?.elapsedSeconds??null);
    const row={seed,name,startTime,origin,destination,elapsed};
    if(elapsed.some(x=>x!==elapsed[0]))row.journeys=journeys.map(j=>j===null?null:{arrivalTime:j.arrivalTime,elapsedSeconds:j.elapsedSeconds,actions:j.actions,metrics:j.metrics});
    rows.push(row);
   }
  }
 }
 const summary={};
 for(let i=1;i<variants.length;i++){const a={improved:0,worsened:0,unchanged:0,gained:0,lost:0};for(const r of rows){const x=r.elapsed[0],y=r.elapsed[i];a[x===y?"unchanged":x===null?"gained":y===null?"lost":y<x?"improved":"worsened"]++}summary[variants[i]]=a}
 return {variants,seeds,starts,pairs,contracts,summary,rows};
}
