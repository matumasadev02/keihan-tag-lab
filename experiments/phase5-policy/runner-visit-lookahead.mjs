import {createBoardActions} from '../../engine/phase4-baseline/board-actions.mjs';
// Research-only goal-directed policy using own station/context and public task.
// No opponent position, no evidence or claim. Exact bounded first-action
// search; return the already-validated baseline on exhaustion.
export function chooseRunnerVisit({board,at,start=0,cap,deadline,ownStation,context,targets,baseline,legalIds,waitSeconds=1,maxNodes=10000,includeAllowedIds=false}){
 const tick=x=>Number.isSafeInteger(x)&&x>=0;
 if(typeof includeAllowedIds!=='boolean'||![at,start,cap,deadline,maxNodes,waitSeconds].every(tick)||start>at||at>=deadline||deadline>=cap||!maxNodes||!waitSeconds||
   !Array.isArray(targets)||!targets.length||new Set(targets).size!==targets.length||targets.some(x=>!board.input.stations.includes(x))||
   !legalIds.includes(baseline.actionId))throw new TypeError('runner search input');
 const actions=createBoardActions(board),wanted=new Set(targets);
 const candidates=(stationId,t,c,limit)=>actions.candidates({position:{mode:'station',stationId,readyAt:t},context:c,at:t,start,cap:limit,waitSeconds});
 const rows=candidates(ownStation,at,context,cap);
 if(rows.length!==legalIds.length||rows.some(r=>!legalIds.includes(r.hint.actionId)))throw new Error('runner legal mismatch');
 const result=(choice,ids)=>({...choice,...(includeAllowedIds?{allowedIds:[...ids].sort()}:{})});
 const fallback=reason=>result({...baseline,reason},[baseline.actionId]);
 if(wanted.has(ownStation))return result({actionId:'wait',rng:baseline.rng,reason:'stay-for-visit'},['wait']);
 function next(r,c){
   const last=r.plan.at(-1);
   return {stationId:r.stationId,at:r.readyAt,context:!last?{...c}:last.kind==='walk'?{kind:'walk',arrivedAt:r.readyAt}:{kind:'alight',arrivedAt:r.readyAt,platformId:last.platform}};
 }
 const queue=[],seen=new Set(),scores=new Map();let expanded=0;
 for(const r of rows)if(r.readyAt<=deadline)queue.push({...next(r,context),first:r.hint.actionId});
 for(let i=0;i<queue.length;i++){
   const q=queue[i],key=JSON.stringify([q.first,q.stationId,q.at,q.context]);
   if(seen.has(key))continue;
   if(++expanded>maxNodes)return fallback('budget-exhausted');
   seen.add(key);
   if(wanted.has(q.stationId)){scores.set(q.first,Math.min(scores.get(q.first)??Infinity,q.at));continue;}
   if(q.at>=deadline)continue;
   for(const r of candidates(q.stationId,q.at,q.context,deadline))queue.push({...next(r,q.context),first:q.first});
 }
 if(!scores.size)return fallback('no-target-route');
 const best=Math.min(...scores.values()),tied=[...scores].filter(x=>x[1]===best).map(x=>x[0]).sort();
 return result({actionId:tied.includes(baseline.actionId)?baseline.actionId:tied[0],rng:baseline.rng,reason:'earliest-visit'},[...scores.keys()]);
}
