// M01 fixed-candidate synthetic comparison only.
import {readFileSync} from 'node:fs';
import {generatePeriodicSchedule} from '../../../engine/routing/periodic-schedule.mjs';
import {createRoutingEngine} from '../../../engine/routing/earliest-arrival.mjs';
import {restrictScenario} from '../../routing-e3b/restrict.mjs';
const read=p=>JSON.parse(readFileSync(new URL(p,import.meta.url),'utf8'));
const graph={stations:read('../../../data/keihan-3way/stations.json'),railEdges:read('../../../data/keihan-3way/rail-edges.json'),walkEdges:read('../../../data/keihan-3way/walk-edges.json')};
const hankyu=read('../../../data/keihan-3way/hankyu-service-patterns.json'),cfg=read('../../base-mobility-candidates.json');

function compare(graph,hankyu,cfg,generate,create,restrict){
 const triples=[["jr_shinosaka","jr_ibaraki","jr_takatsuki"],["hk_awaji","hk_minami_ibaraki","hk_ibarakishi"],["kh_kyobashi","kh_noe","kh_moriguchishi"],["kh_yodoyabashi","kh_kitahama","kh_temmabashi"]];
 const modes=["baseline","mission","observation","price"],rows=[],checks=[];
 const ck=(n,v)=>{if(!v)throw Error(n);checks.push(n)};
 for(const seed of [1,2]){
  const scenario=generate(graph,hankyu,{horizon:14400,firstDeparture:0,lastDeparture:10800,dwellSeconds:20,seed,buffers:{initial:30,walk:60,samePlatform:30,differentPlatform:90}});
  const engines=Object.fromEntries(["RHK","ALL"].map(k=>[k,create(restrict(scenario,cfg,k).input)]));
  for(const triple of triples)for(const [origin,via,destination] of [triple,triple.slice().reverse()])for(const start of [1800,2100,2400]){
   const candidates=[];
   for(const [network,e] of Object.entries(engines)){
    const q=(origin,destination,startTime)=>e.earliestArrival({origin,destination,startTime,deadline:10800});
    const direct=q(origin,destination,start),first=q(origin,via,start),second=first?q(via,destination,first.arrivalTime+120):null;
    for(const [stop,legs] of [[false,[direct]],[true,[first,second]]]){
     if(legs.some(x=>!x))continue;
     const elapsed=legs.at(-1).arrivalTime-start,ride=legs.reduce((a,x)=>a+x.metrics.rideSeconds,0),actions=legs.flatMap(x=>x.actions);
     // Fixed-tick aboard proxy only; not actual location publication or interception.
     const ticks=[];for(let t=Math.ceil(start/600)*600;t<start+elapsed;t+=600)if(actions.some(a=>a.kind==="board"&&a.departure<=t&&t<a.end))ticks.push(t);
     const places=[...new Set([origin,destination,...(stop?[via]:[]),...actions.flatMap(a=>[a.from,a.to,a.station].filter(x=>typeof x==="string"))])].sort();
     candidates.push({id:`${network}-${stop?"via":"direct"}`,network,stop,elapsed,ride,aboardTicks:ticks.length,places,actions});
    }
   }
   if(candidates.length!==4)throw Error("candidate coverage");
   const scored=candidates.map(c=>({...c,proxyCost:c.network==="ALL"?Math.max(0,candidates.find(x=>x.network==="RHK"&&x.stop===c.stop).elapsed-c.elapsed):0}));
   const outcomes={};
   for(const mode of modes){
    const values=scored.map(c=>({id:c.id,utility:c.elapsed-(mode==="mission"&&c.stop?600:0)+(mode==="observation"?300*c.aboardTicks:0)+(mode==="price"?c.proxyCost:0)}));
    const min=Math.min(...values.map(v=>v.utility)),best=values.filter(v=>v.utility===min).map(v=>v.id);
    outcomes[mode]={values,best};
   }
   rows.push({seed,start,origin,via,destination,candidates:scored,outcomes});
  }
 }
 const summary={};
 for(const mode of modes){
  const picked=rows.map(r=>r.candidates.filter(c=>r.outcomes[mode].best.includes(c.id)));
  // Ties remain sets; ranges are per-case minima/maxima, not a selected tie policy.
  const range=key=>[picked.reduce((a,cs)=>a+Math.min(...cs.map(key)),0),picked.reduce((a,cs)=>a+Math.max(...cs.map(key)),0)];
  summary[mode]={cases:picked.length,ties:picked.filter(cs=>cs.length>1).length,via:range(c=>Number(c.stop)),rideSeconds:range(c=>c.ride),aboardTicks:range(c=>c.aboardTicks),candidatePlaces:range(c=>c.places.length),proxyCost:range(c=>mode==="price"?c.proxyCost:0),allNetwork:range(c=>Number(c.network==="ALL"))};
 }
 ck("48 cases",rows.length===48);
 ck("same-four-candidates",rows.every(r=>modes.every(m=>r.outcomes[m].values.length===4&&r.outcomes[m].values.every((v,i)=>v.id===r.candidates[i].id))));
 ck("baseline-no-charge",summary.baseline.proxyCost.every(x=>x===0));
 ck("baseline-min-time",rows.every(r=>r.outcomes.baseline.best.every(id=>r.candidates.find(c=>c.id===id).elapsed===Math.min(...r.candidates.map(c=>c.elapsed)))));
 ck("mission-shift",rows.some(r=>JSON.stringify(r.outcomes.baseline.best)!==JSON.stringify(r.outcomes.mission.best)));
 ck("observation-shift",rows.some(r=>JSON.stringify(r.outcomes.baseline.best)!==JSON.stringify(r.outcomes.observation.best)));
 ck("price-shift",rows.some(r=>JSON.stringify(r.outcomes.baseline.best)!==JSON.stringify(r.outcomes.price.best)));
 ck("proxy-not-negative",rows.every(r=>r.candidates.every(c=>c.proxyCost>=0)));
 ck("base-reachable",rows.every(r=>r.candidates.some(c=>c.network==="RHK"&&!c.stop)));
 ck("kitahama",rows.filter(r=>r.via==="kh_kitahama").length===12&&rows.filter(r=>r.via==="kh_kitahama").every(r=>r.candidates.some(c=>c.network==="RHK"&&c.stop)));
 return {checks,summary,rows};
}
console.log(JSON.stringify(compare(graph,hankyu,cfg,generatePeriodicSchedule,createRoutingEngine,restrictScenario),null,2));
