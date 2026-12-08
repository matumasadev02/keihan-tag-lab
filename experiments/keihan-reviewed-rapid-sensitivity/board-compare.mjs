import {createRoutingEngine} from "../../engine/routing/earliest-arrival.mjs";
import {restrictScenario} from "../routing-e3b/restrict.mjs";
import {makeReviewedScenario} from "./scenario.mjs";
export function compareBoard(graph,hankyu,config,obs,evidence,offset,count){
 const variants=["baseline","rapid3","reviewed"];
 const options={horizon:23400,firstDeparture:0,lastDeparture:23400,dwellSeconds:20,seed:20261202,buffers:{initial:0,walk:120,samePlatform:60,differentPlatform:180}};
 const startTime=3600;
 const ids=graph.stations.map(s=>s.id).sort();
 if(!Number.isSafeInteger(offset)||!Number.isSafeInteger(count)||offset<0||count<1||offset+count>ids.length)throw Error("invalid origin slice");
 const scenarios=variants.map(v=>makeReviewedScenario(graph,hankyu,options,obs,evidence,v));
 const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 const rhk=scenarios.map(s=>restrictScenario(s,config,"RHK").input);
 if(!rhk.slice(1).every(s=>eq(s,rhk[0])))throw Error("RHK inputs differ");
 const other=d=>d.serviceId!==obs.serviceId;
 const untargeted=s=>{const keys=new Set(s.manifest.directions.filter(other).map(d=>d.key));const ms=s.manifest.tripMetadata.filter(m=>keys.has(m.directionKey));const ids=new Set(ms.map(m=>m.tripId));return {directions:s.manifest.directions.filter(other),metadata:ms,trips:s.input.trips.filter(t=>ids.has(t.tripId))}};
 for(const s of scenarios.slice(1))if(!eq(s.manifest.phases,scenarios[0].manifest.phases)||!eq(untargeted(s),untargeted(scenarios[0]))||!eq(s.input.walks,scenarios[0].input.walks)||!eq(s.input.buffers,scenarios[0].input.buffers)||!eq(s.input.stations,scenarios[0].input.stations))throw Error("non-target input changed");
 const engines=scenarios.map(s=>createRoutingEngine(restrictScenario(s,config,"ALL").input));
 const origins=ids.slice(offset,offset+count);
 const rows=origins.flatMap(origin=>ids.filter(destination=>destination!==origin).map(destination=>{
  const elapsed=engines.map(e=>e.earliestArrival({origin,destination,startTime})?.elapsedSeconds??null);
  return {origin,destination,elapsed};
 }));
 const summary={};
 for(let i=1;i<variants.length;i++){
  const a={improved:0,worsened:0,unchanged:0,gained:0,lost:0,minDelta:null,maxDelta:null};
  for(const r of rows){const x=r.elapsed[0],y=r.elapsed[i];a[x===y?"unchanged":x===null?"gained":y===null?"lost":y<x?"improved":"worsened"]++;if(x!==null&&y!==null){const delta=y-x;a.minDelta=a.minDelta===null?delta:Math.min(a.minDelta,delta);a.maxDelta=a.maxDelta===null?delta:Math.max(a.maxDelta,delta);}}
  summary[variants[i]]=a;
 }
 return {variants,options,startTime,offset,count,totalOrigins:ids.length,totalPairs:ids.length*(ids.length-1),origins,rhkInputIdentical:true,nonTargetInputIdentical:true,summary,rows};
}
