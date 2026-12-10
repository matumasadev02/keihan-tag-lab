import {createP02} from '../../../engine/phase4-baseline/p02-policy.mjs';
import {createRoutingEngine} from '../../../engine/routing/earliest-arrival.mjs';
import {policyInput} from '../../../engine/phase4-baseline/contract.mjs';

export function createP03Runner(timetable,regionStations,{maxAgeSeconds}){
 const cmp=(a,b)=>a<b?-1:a>b?1:0;
 if(!Number.isSafeInteger(maxAgeSeconds)||maxAgeSeconds<0)throw new TypeError("observation age");
 const base=createP02(timetable,regionStations),router=createRoutingEngine(timetable);
 const stations=new Set(timetable.stations);
 function choose(input,estimates,rng){
  const view=policyInput(input,["west","east",...Object.keys(regionStations)]);
  if(view.role!=="runner")throw new TypeError("P03 runner view");
  // Existing P02 performs all estimate / hint / RNG validation.
  const prior=base.choose(view,estimates,rng);
  const latest=new Map();
  for(const n of view.publishedLocations){
   if(n.teamId===view.teamId)continue;
   if(!stations.has(n.stationId))throw new TypeError("public station");
   const xs=latest.get(n.teamId)??[];
   if(!xs.length||n.observedAt>xs[0].observedAt)latest.set(n.teamId,[n]);
   else if(n.observedAt===xs[0].observedAt)xs.push(n);
  }
  // Missing or stale information is not evidence that a hunter is absent.
  // Conflicting observations are not used as a unique position.
  const observations=[...latest.values()].filter(xs=>view.at-xs[0].observedAt<=maxAgeSeconds&&new Set(xs.map(x=>x.stationId)).size===1).map(xs=>xs[0]);
  if(!observations.length)return prior;
  const destinations=[...new Set(estimates.map(x=>x.stationId))].sort(cmp);
  const arrivals=observations.map(o=>router.earliestArrivals({origin:o.stationId,startTime:o.observedAt,deadline:timetable.horizon},destinations));
  const scores=estimates.map(e=>{
   // Lower-bound arrival margin from disclosed station samples, ignoring
   // prior transfer context. Unreachable within the finite horizon is censored.
   const margin=Math.min(...arrivals.map(x=>(x.get(e.stationId)??(timetable.horizon+1))-e.readyAt));
   return {id:e.actionId,margin};
  }).sort((a,b)=>b.margin-a.margin||cmp(a.id,b.id));
  const best=scores.filter(s=>s.margin===scores[0].margin);
  return {rng:prior.rng,actionId:best[Math.floor(prior.rng/4294967296*best.length)].id};
 }
 return Object.freeze({choose});
}
