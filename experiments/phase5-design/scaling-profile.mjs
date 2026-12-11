import {performance} from 'node:perf_hooks';
import {createRoutingEngine} from '../../engine/routing/earliest-arrival.mjs';
import {enumeratePublicRoots} from '../phase5-missions/public-history-roots.mjs';
import {estimatePublicBelief} from '../phase5-policy/public-belief.mjs';
import {railSettings} from './rail-four-condition.mjs';
import {pathToFileURL} from 'node:url';
// Synthetic size sweep, not the real 59-station board or full Phase 5 scaling.
function lineBoard(n){
 const stations=Array.from({length:n},(_,i)=>'s'+i);
 const walks=stations.slice(1).flatMap((s,i)=>[[stations[i],s],[s,stations[i]]].map(([fromStationId,toStationId])=>({linkId:fromStationId+'-'+toStationId,fromStationId,toStationId,duration:3})));
 const trips=[0,30,60].map(t=>({tripId:'train'+t,serviceId:'line',stops:stations.map((stationId,i)=>({stationId,platformId:'p',arrival:t+2*i,departure:t+2*i,canBoard:i<n-1,canAlight:i>0}))}));
 return {horizon:240,stations,walks,trips,buffers:{initial:0,walk:1,samePlatform:1,differentPlatform:3}};
}
const median=xs=>[...xs].sort((a,b)=>a-b)[Math.floor(xs.length/2)];
export function runScalingProfile(){
 const routing=[4,16,32,59].map(n=>{
   const table=lineBoard(n),engine=createRoutingEngine(table),durations=[],checks=[];
   const queries=Array.from({length:24},(_,i)=>({origin:table.stations[i%(n-1)],destination:table.stations[n-1-i%(n-1)],startTime:i%8,deadline:240}));
   const run=()=>queries.map(q=>engine.earliestArrival(q));
   run(); // warmup
   for(let i=0;i<5;i++){const start=performance.now(),results=run();durations.push(performance.now()-start);checks.push(results.map(x=>x?{arrival:x.arrivalTime,expanded:x.expandedLabels}:null));}
   return {stations:n,queries:queries.length,repeats:5,medianBatchMs:median(durations),durations,checks};
 });
 const settings=railSettings(),board=settings.board,base={board,start:2,cap:14,initialStations:settings.researchLoop.initialStations,history:[]};
 const model=[3,6,9,11].flatMap(offset=>[16,128,10000].map(maxStates=>{
   const input={...base,at:base.start+offset,maxStates},times=[],checks=[];
   for(let j=0;j<5;j++){const t=performance.now(),roots=enumeratePublicRoots(input),belief=estimatePublicBelief(input);times.push(performance.now()-t);checks.push({rootsKind:roots.kind,rootCount:roots.roots.length,beliefKind:belief.kind,expanded:belief.expanded,beliefCount:belief.distribution.length,supportEqual:roots.kind==='enumerated'&&belief.kind==='estimated-belief'?JSON.stringify(roots.roots)===JSON.stringify(belief.distribution.map(x=>x.state)):null});}
   return {offset,maxStates,medianBatchMs:median(times),times,checks};
 }));
 return {schema:'phase5-synthetic-scaling-v1',environment:{node:process.version,arch:process.arch,platform:process.platform},routing,model};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)console.log(JSON.stringify(runScalingProfile(),null,2));
