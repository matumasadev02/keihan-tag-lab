// Forecast only from delivered public observations; sum of marginal
// probabilities is expected station occupancy, not a capture probability.
export function chooseEventAvoidance({estimators,hunters,actions,at,start,cap,waitSeconds,ownStation,context,baseline,allowedIds}){
 const rows=actions.candidates({position:{mode:'station',stationId:ownStation,readyAt:at},context,at,start,cap,waitSeconds});
 const legal=new Set(rows.map(r=>r.hint.actionId));
 if(!allowedIds.length||new Set(allowedIds).size!==allowedIds.length||!allowedIds.every(id=>legal.has(id))||!allowedIds.includes(baseline.actionId))throw new TypeError('event avoidance legal subset');
 const candidates=rows.filter(r=>allowedIds.includes(r.hint.actionId)&&r.readyAt<cap);
 const fallback=reason=>({...baseline,reason});
 if(!candidates.length)return fallback('no-forecast');
 const predictions=hunters.map(h=>new Map(estimators.get(h.id).forecast({at,history:h.history,forecastTimes:[at,...candidates.map(r=>r.readyAt)]}).results.map(x=>[x.at,x.result])));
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
