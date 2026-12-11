import {createBoardActions} from '../../engine/phase4-baseline/board-actions.mjs';
import {createP02} from '../../engine/phase4-baseline/p02-policy.mjs';
import {policyInput} from '../../engine/phase4-baseline/contract.mjs';
import {estimatePublicBeliefBatch} from './public-belief.mjs';
// One-step station-presence proxy, not capture probability or game evidence.
export function chooseBeliefAction({board,at,start=0,cap,ownStation,context,teamId,initialStations,history,seed,waitSeconds=1,maxStates=10000}){
 const actions=createBoardActions(board),ownPosition={mode:'station',stationId:ownStation,readyAt:at};
 const rows=actions.candidates({position:ownPosition,context,at,start,cap,waitSeconds});
 const view=policyInput({teamId,role:'hunter',at,ownPosition,publishedLocations:[],actionHints:rows.map(r=>r.hint)});
 const base=createP02(board.input,{}).choose(view,rows.map(r=>({actionId:r.hint.actionId,stationId:r.stationId,readyAt:r.readyAt})),seed);
 const fallback=reason=>({actionId:base.actionId,rng:base.rng,reason});
 const input={board,at,start,cap,initialStations,history,waitSeconds,maxStates};
 const forecasts=new Map(estimatePublicBeliefBatch({...input,forecastTimes:[at,...rows.filter(r=>r.readyAt<cap).map(r=>r.readyAt)]}).results.map(x=>[x.at,x.result]));
 const current=forecasts.get(at); // rejects future publication at decision time
 if(current.kind!=='estimated-belief')return fallback(current.kind);
 const scores=[];
 for(const row of rows){
   if(row.readyAt>=cap)continue; // no forecast at or past terminal cap
   const r=forecasts.get(row.readyAt);
   if(r.kind!=='estimated-belief')return fallback(r.kind);
   const mass=r.distribution.reduce((sum,x)=>sum+(['station','waiting','transfer'].includes(x.state.mode)&&x.state.stationId===row.stationId?x.mass:0),0);
   scores.push({actionId:row.hint.actionId,mass});
 }
 if(!scores.length)return fallback('no-forecast');
 const best=Math.max(...scores.map(r=>r.mass));
 if(best<=0)return fallback('no-positive-mass');
 const tied=scores.filter(r=>Math.abs(r.mass-best)<=1e-12).map(r=>r.actionId).sort();
 return {actionId:tied.includes(base.actionId)?base.actionId:tied[0],rng:base.rng,reason:'belief-station-presence'};
}
