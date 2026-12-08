import {createRoutingEngine} from "../../engine/routing/earliest-arrival.mjs";
import {restrictScenario} from "../routing-e3b/restrict.mjs";
import {makeReviewedScenario} from "./scenario.mjs";
export function traceExtremes(graph,hankyu,config,obs,evidence,rows){
 const variants=["baseline","rapid3","reviewed"];
 const options={horizon:23400,firstDeparture:0,lastDeparture:23400,dwellSeconds:20,seed:20261202,buffers:{initial:0,walk:120,samePlatform:60,differentPlatform:180}};
 const engines=variants.map(v=>createRoutingEngine(restrictScenario(makeReviewedScenario(graph,hankyu,options,obs,evidence,v),config,"ALL").input));
 const startTime=3600;
 const finite=rows.filter(r=>r.elapsed[0]!==null&&r.elapsed[2]!==null);
 const delta=r=>r.elapsed[2]-r.elapsed[0];
 const min=Math.min(...finite.map(delta)),max=Math.max(...finite.map(delta));
 const ids=graph.stations.map(s=>s.id);
 const keys=new Set(rows.map(r=>JSON.stringify([r.origin,r.destination])));
 if(rows.length!==ids.length*(ids.length-1)||keys.size!==rows.length||rows.some(r=>!ids.includes(r.origin)||!ids.includes(r.destination)||r.origin===r.destination))throw Error("invalid OD coverage");
 const selected=finite.filter(r=>delta(r)===min||delta(r)===max);
 return {variants,options,startTime,min,max,rows:selected.map(r=>{
  const journeys=engines.map(e=>e.earliestArrival({origin:r.origin,destination:r.destination,startTime}));
  if(JSON.stringify(journeys.map(j=>j?.elapsedSeconds??null))!==JSON.stringify(r.elapsed))throw Error("saved elapsed mismatch");
  return {...r,deltaSeconds:delta(r),journeys:journeys.map(j=>j===null?null:{arrivalTime:j.arrivalTime,elapsedSeconds:j.elapsedSeconds,actions:j.actions,metrics:j.metrics})};
 })};
}
