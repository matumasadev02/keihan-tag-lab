// One-step expected station presence on the event-driven public model.
// Baseline is already validated and has consumed exactly one movement draw.
export function chooseEventBeliefAction({estimator,actions,at,start,cap,waitSeconds,ownStation,context,history,baseline,legalIds,includePredictionAudit=false,recordInput}){
 recordInput?.({at,history});
 const rows=actions.candidates({position:{mode:'station',stationId:ownStation,readyAt:at},context,at,start,cap,waitSeconds});
 if(rows.length!==legalIds.length||rows.some(r=>!legalIds.includes(r.hint.actionId))||!legalIds.includes(baseline.actionId))throw new Error('event hunter legal mismatch');
 const candidates=rows.filter(r=>r.readyAt<cap);
 const audit=(required,reason)=>includePredictionAudit?{predictionAudit:{required,budgetExhausted:required&&reason==='budget-exhausted',reason}}:{};
 let required=false;
 const fallback=reason=>({...baseline,reason,...audit(required,reason)});
 if(!candidates.length)return fallback('no-forecast');
 required=true;
 const forecast=estimator.forecast({at,history,forecastTimes:[at,...candidates.map(r=>r.readyAt)]});
 if(forecast.current.kind!=='estimated-belief')return fallback(forecast.current.kind);
 const by=new Map(forecast.results.map(r=>[r.at,r.result]));
 const scores=[];
 for(const row of candidates){
   const r=by.get(row.readyAt);
   if(r.kind!=='estimated-belief')return fallback(r.kind);
   const mass=r.distribution.reduce((n,x)=>n+(['station','waiting','transfer'].includes(x.state.mode)&&x.state.stationId===row.stationId?x.mass:0),0);
   scores.push({id:row.hint.actionId,mass});
 }
 const best=Math.max(...scores.map(x=>x.mass));
 if(!(best>0))return fallback('no-positive-mass');
 const tied=scores.filter(x=>Math.abs(x.mass-best)<=1e-12).map(x=>x.id).sort();
 return {actionId:tied.includes(baseline.actionId)?baseline.actionId:tied[0],rng:baseline.rng,reason:'belief-station-presence',...audit(required,'belief-station-presence')};
}
