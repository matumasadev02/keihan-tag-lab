import {createRoutingEngine} from '../routing/earliest-arrival.mjs';
import {policyInput} from './contract.mjs';
import {createP02} from './p02-policy.mjs';
const cmp=(a,b)=>a<b?-1:a>b?1:0;
// Optimistic set of possible OFF-TRAIN stations, not a posterior
// distribution or proof of actual whereabouts. Ignore transfer/walk
// history at the observation root to avoid overconfident pruning.
export function createP03(timetable,regionStations){
  const fallback=createP02(timetable,regionStations);
  const router=createRoutingEngine(timetable),stations=[...timetable.stations].sort(cmp);
  const regions=Object.fromEntries(Object.entries(regionStations).map(([k,v])=>[k,[...v]]));
  const horizon=timetable.horizon;
  function possible(input){
    const view=policyInput(input,['west','east',...Object.keys(regions)]);
    if(view.role!=='hunter'||view.at>horizon)throw new TypeError('P03 hunter view');
    const n=view.regionNotices[0];
    if(!n||n.region===null||!Object.hasOwn(regions,n.region))return {kind:'unknown',stations:[...stations]};
    const reachable=new Set();
    for(const origin of regions[n.region])for(const destination of router.earliestArrivals(
      {origin,startTime:n.observedAt,deadline:view.at},stations).keys())reachable.add(destination);
    return {kind:'station-candidates',stations:stations.filter(destination=>reachable.has(destination))};
  }
  function choose(input,estimates,rng){
    const view=policyInput(input,['west','east',...Object.keys(regions)]),set=possible(view);
    const base=fallback.choose(view,estimates,rng);
    if(set.kind==='unknown'||!set.stations.length)return base;
    // Maximize coverage of the estimated set by the horizon, then minimize
    // summed arrival times for the covered stations. No uniform-probability claim.
    const scores=estimates.map(e=>{
      const arrivals=router.earliestArrivals({origin:e.stationId,startTime:e.readyAt,deadline:horizon},set.stations);
      const times=[...arrivals.values()];
      return {actionId:e.actionId,count:times.length,sum:times.reduce((a,b)=>a+BigInt(b),0n)};
    }).sort((a,b)=>b.count-a.count||cmp(a.sum,b.sum)||cmp(a.actionId,b.actionId));
    const best=scores.filter(x=>x.count===scores[0].count&&x.sum===scores[0].sum);
    return {rng:base.rng,actionId:best[Math.floor(base.rng/4294967296*best.length)].actionId};
  }
  return Object.freeze({possible,choose});
}
