// Research only: fixed synthetic timetable and explicit direction queries.
import {readFileSync} from 'node:fs';
import {generatePeriodicSchedule} from '../../../engine/routing/periodic-schedule.mjs';
import {createRoutingEngine} from '../../../engine/routing/earliest-arrival.mjs';
import {restrictScenario} from '../../routing-e3b/restrict.mjs';
const read=p=>JSON.parse(readFileSync(new URL(p,import.meta.url),'utf8'));
const graph={stations:read('../../../data/keihan-3way/stations.json'),railEdges:read('../../../data/keihan-3way/rail-edges.json'),walkEdges:read('../../../data/keihan-3way/walk-edges.json')};
const hankyu=read('../../../data/keihan-3way/hankyu-service-patterns.json'),cfg=read('../../base-mobility-candidates.json');
function compare(graph,hankyu,cfg,generate,create,restrict){
 const rows=[],checks=[];const ck=(name,v)=>{if(!v)throw Error(name);checks.push(name);};
 const pairs=[["jr_shinosaka","jr_takatsuki"],["hk_awaji","hk_ibarakishi"],["kh_kyobashi","kh_moriguchishi"],["kh_yodoyabashi","kh_kitahama"],["kh_yodoyabashi","jr_kyobashi"]];
 for(const seed of [1,2]){
  const scenario=generate(graph,hankyu,{horizon:14400,firstDeparture:0,lastDeparture:10800,dwellSeconds:20,seed,buffers:{initial:30,walk:60,samePlatform:30,differentPlatform:90}});
  const engines=Object.fromEntries(["L","RHK","ALL"].map(k=>[k,create(restrict(scenario,cfg,k).input)]));
  for(const pair of pairs)for(const [origin,destination] of [pair,pair.slice().reverse()])for(const startTime of [1800,2100,2400]){
   const paths={};for(const [k,e] of Object.entries(engines)){const x=e.earliestArrival({origin,destination,startTime,deadline:10800});paths[k]=x?{elapsed:x.elapsedSeconds,ride:x.metrics.rideSeconds,wait:x.metrics.waitSeconds,walk:x.metrics.walkSeconds,transfers:x.metrics.transfers,actions:x.actions}:null;}
   for(const k of ["L","RHK","ALL"]){const x=paths[k];if(x&&x.elapsed!==x.ride+x.wait+x.walk)throw Error("time accounting");}
   for(const [small,large] of [["L","RHK"],["RHK","ALL"]])if(paths[small]&&(!paths[large]||paths[large].elapsed>paths[small].elapsed))throw Error("subset monotonicity");
   const advantage=paths.RHK&&paths.ALL?paths.RHK.elapsed-paths.ALL.elapsed:null;
   rows.push({seed,origin,destination,startTime,paths,advantage});
  }
 }
 ck("case-count",rows.length===60);ck("kitahama-free-candidate",rows.filter(x=>[x.origin,x.destination].includes("kh_kitahama")).every(x=>x.paths.RHK!==null));ck("strict-local-unreachable",rows.some(x=>x.origin==="kh_kitahama"&&!x.paths.L));ck("directional-differences",rows.some(x=>rows.some(y=>x.seed===y.seed&&x.startTime===y.startTime&&x.origin===y.destination&&x.destination===y.origin&&x.advantage!==y.advantage)));ck("wait-and-ride",rows.some(x=>x.paths.ALL.wait>0));ck("transfers",rows.some(x=>x.paths.ALL.transfers>0||x.paths.RHK?.transfers>0));
 // Compare total advantage before clipping vs per-segment clipping, not a charge rule.
 ck("split",Math.max(0,3+5-4-2)===2&&Math.max(0,3-4)+Math.max(0,5-2)===3);
 const summary={count:rows.length,localReachable:rows.filter(x=>x.paths.L).length,baseReachable:rows.filter(x=>x.paths.RHK).length,allReachable:rows.filter(x=>x.paths.ALL).length,advantagePositive:rows.filter(x=>x.advantage>0).length,advantageZero:rows.filter(x=>x.advantage===0).length,advantageUnknown:rows.filter(x=>x.advantage===null).length,maxAdvantage:Math.max(...rows.map(x=>x.advantage??0))};
 return {checks,summary,rows};
}
console.log(JSON.stringify(compare(graph,hankyu,cfg,generatePeriodicSchedule,createRoutingEngine,restrictScenario),null,2));
