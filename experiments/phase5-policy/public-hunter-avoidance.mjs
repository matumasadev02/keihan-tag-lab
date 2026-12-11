import {createBoardActions} from '../../engine/phase4-baseline/board-actions.mjs';
import {estimatePublicBeliefBatch} from './public-belief.mjs';
// Hypothetical public hunter histories only. A sum of station-presence
// probabilities is expected hunter count, not the probability of capture.
// The caller supplies an already legal mission-compatible action subset.
export function choosePublicAvoidance({board,at,start=0,cap,ownStation,context,hunters,baseline,allowedIds,waitSeconds=1,maxStates=10000,maxStations=4}){
 const actions=createBoardActions(board);
 const rows=actions.candidates({position:{mode:'station',stationId:ownStation,readyAt:at},context,at,start,cap,waitSeconds});
 const legal=new Set(rows.map(r=>r.hint.actionId));
 if(!Array.isArray(allowedIds)||!allowedIds.length||new Set(allowedIds).size!==allowedIds.length||!allowedIds.every(id=>legal.has(id))||!allowedIds.includes(baseline?.actionId)||
   !Array.isArray(hunters)||hunters.length>2||new Set(hunters.map(h=>h?.id)).size!==hunters.length||
   hunters.some(h=>!h||Object.keys(h).length!==3||typeof h.id!=='string'||!h.id||!Array.isArray(h.history)||!Array.isArray(h.initialStations)))throw new TypeError('avoidance scope');
 const fallback=reason=>({...baseline,reason});
 if(!hunters.length)return fallback('no-public-hunter-model');
 const candidates=rows.filter(r=>allowedIds.includes(r.hint.actionId)&&r.readyAt<cap);
 if(!candidates.length)return fallback('no-forecast');
 const forecastTimes=[at,...candidates.map(r=>r.readyAt)];
 const predictions=hunters.map(h=>new Map(estimatePublicBeliefBatch({board,at,start,cap,initialStations:h.initialStations,history:h.history,waitSeconds,maxStates,maxStations,forecastTimes}).results.map(x=>[x.at,x.result])));
 const risks=[];
 for(const row of candidates){
   const results=predictions.map(p=>p.get(row.readyAt));
   if(results.some(r=>r.kind!=='estimated-belief'))return fallback('prediction-unavailable');
   const risk=results.reduce((sum,r)=>sum+r.distribution.reduce((n,x)=>n+(['station','waiting','transfer'].includes(x.state.mode)&&x.state.stationId===row.stationId?x.mass:0),0),0);
   risks.push({id:row.hint.actionId,risk});
 }
 const best=Math.min(...risks.map(x=>x.risk)),tied=risks.filter(x=>Math.abs(x.risk-best)<=1e-12).map(x=>x.id).sort();
 return {actionId:tied.includes(baseline.actionId)?baseline.actionId:tied[0],rng:baseline.rng,reason:'public-hunter-avoidance'};
}
