import {createRoutingEngine} from '../routing/earliest-arrival.mjs';
import {policyInput} from './contract.mjs';
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const tick=x=>Number.isSafeInteger(x)&&x>=0;
// Research P02. Candidate arrival estimates derive only from own legal
// moves and the public timetable. They are not actual arrival evidence.
export function createP02(timetable,regionStations){
  const router=createRoutingEngine(timetable);
  const stations=[...timetable.stations].sort(cmp),horizon=timetable.horizon;
  const regions=Object.fromEntries(Object.entries(regionStations).map(([k,v])=>{
    if(!Array.isArray(v)||!v.length||v.some(x=>!stations.includes(x))||new Set(v).size!==v.length)throw new TypeError('region stations');
    return [k,[...v].sort(cmp)];
  }));
  function choose(input,estimates,rng){
    const view=policyInput(input);
    if(!Number.isInteger(rng)||rng<0||rng>0xffffffff||view.ownPosition.mode!=='station'||view.at>horizon||
      !Array.isArray(estimates)||estimates.length!==view.actionHints.length||!estimates.length)throw new TypeError('policy estimates');
    const hints=new Map(view.actionHints.map(h=>[h.actionId,h])),seen=new Set(),candidates=[];
    for(const e of estimates){
      const h=hints.get(e?.actionId);
      if(!h||seen.has(e.actionId)||Object.keys(e).length!==3||!Object.hasOwn(e,'stationId')||!Object.hasOwn(e,'readyAt')||
        !stations.includes(e.stationId)||!tick(e.readyAt)||e.readyAt<=view.at||e.readyAt>horizon||
        e.stationId!==(h.kind==='wait'?view.ownPosition.stationId:h.destination))throw new TypeError('candidate estimate');
      seen.add(e.actionId);candidates.push({...e});
    }
    const notice=view.regionNotices[0],target=view.role==='hunter'&&notice?.region!==null&&notice&&Object.hasOwn(regions,notice.region)?regions[notice.region]:null;
    const scores=candidates.map(e=>{
      // Deliberately optimistic: start at projected own next ready time;
      // exact transfer context stays in the scheduler's legality checks.
      const arrivals=(target??stations).map(destination=>router.earliestArrival({origin:e.stationId,destination,startTime:e.readyAt,deadline:horizon})?.arrivalTime??null);
      const reachable=arrivals.filter(x=>x!==null);
      const score=target?(reachable.length?Math.min(...reachable):Infinity):-reachable.length;
      return {id:e.actionId,score};
    }).sort((a,b)=>cmp(a.score,b.score)||cmp(a.id,b.id));
    const best=scores.filter(x=>x.score===scores[0].score);
    const next=(Math.imul(1664525,rng)+1013904223)>>>0;
    return {actionId:best[Math.floor(next/4294967296*best.length)].id,rng:next};
  }
  return Object.freeze({choose});
}
