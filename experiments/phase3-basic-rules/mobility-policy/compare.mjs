// Research only: synthetic timetable and fixed destination/waypoint choices.
import {readFileSync} from 'node:fs';
import {generatePeriodicSchedule} from '../../../engine/routing/periodic-schedule.mjs';
import {createRoutingEngine} from '../../../engine/routing/earliest-arrival.mjs';
import {restrictScenario} from '../../routing-e3b/restrict.mjs';
const read=p=>JSON.parse(readFileSync(new URL(p,import.meta.url),'utf8'));
const graph={stations:read('../../../data/keihan-3way/stations.json'),railEdges:read('../../../data/keihan-3way/rail-edges.json'),walkEdges:read('../../../data/keihan-3way/walk-edges.json')};
const hankyu=read('../../../data/keihan-3way/hankyu-service-patterns.json'),cfg=read('../../base-mobility-candidates.json');
function compare(graph,hankyu,cfg,generate,create,restrict){
 const triples=[["jr_shinosaka","jr_ibaraki","jr_takatsuki"],["hk_awaji","hk_minami_ibaraki","hk_ibarakishi"],["kh_kyobashi","kh_noe","kh_moriguchishi"],["kh_yodoyabashi","kh_kitahama","kh_temmabashi"]];
 const rows=[];for(const seed of [1,2]){const scenario=generate(graph,hankyu,{horizon:14400,firstDeparture:0,lastDeparture:10800,dwellSeconds:20,seed,buffers:{initial:30,walk:60,samePlatform:30,differentPlatform:90}});const engines=Object.fromEntries(["RHK","ALL"].map(k=>[k,create(restrict(scenario,cfg,k).input)]));for(const triple of triples)for(const [origin,via,destination] of [triple,triple.slice().reverse()])for(const startTime of [1800,2100,2400]){
  const paths={};for(const [name,e] of Object.entries(engines)){const q=(origin,destination,startTime)=>e.earliestArrival({origin,destination,startTime,deadline:10800});const direct=q(origin,destination,startTime),first=q(origin,via,startTime),second=first?q(via,destination,first.arrivalTime+120):null;paths[name]={direct:direct?.elapsedSeconds??null,via:second?second.arrivalTime-startTime:null};}
  for(const k of ["RHK","ALL"])if(paths[k].via!==null&&(paths[k].direct===null||paths[k].via<paths[k].direct))throw Error("direct lower bound");
  if(paths.RHK.direct!==null&&(paths.ALL.direct===null||paths.ALL.direct>paths.RHK.direct))throw Error("subset");
  rows.push({seed,origin,via,destination,startTime,paths});
 }}
 const checks=[],ck=(n,v)=>{if(!v)throw Error(n);checks.push(n);};ck("48",rows.length===48);ck("base-reachable",rows.every(x=>x.paths.RHK.direct!==null&&x.paths.RHK.via!==null));ck("all-reachable",rows.every(x=>x.paths.ALL.direct!==null&&x.paths.ALL.via!==null));ck("stop-delay",rows.every(x=>x.paths.ALL.via>=x.paths.ALL.direct));ck("some-speed",rows.some(x=>x.paths.ALL.direct<x.paths.RHK.direct));
 // Four independent controls: optional via stop benefit and fast-route opportunity cost (not actual game points).
 const results=[];for(const benefit of [0,300,600])for(const fastCost of [0,300,600]){let via=0,fast=0,ties=0;for(const row of rows){const choices=[["RHK-direct",row.paths.RHK.direct],["RHK-via",row.paths.RHK.via-benefit],["ALL-direct",row.paths.ALL.direct+fastCost],["ALL-via",row.paths.ALL.via+fastCost-benefit]];const min=Math.min(...choices.map(x=>x[1])),best=choices.filter(x=>x[1]===min);if(best.length>1)ties++;if(best.every(x=>x[0].endsWith("-via")))via++;if(best.every(x=>x[0].startsWith("ALL")))fast++;}results.push({benefit,fastCost,viaOnly:via,allOnly:fast,ties});}
 ck("grid",results.length===9);return {checks,rows,results};
}
console.log(JSON.stringify(compare(graph,hankyu,cfg,generatePeriodicSchedule,createRoutingEngine,restrictScenario),null,2));
