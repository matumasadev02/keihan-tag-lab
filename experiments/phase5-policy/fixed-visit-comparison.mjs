// Fixed four-station solo synthetic comparator, not a full match.
// Uses the same legal candidates and P02 draw on both sides. A station
// presence at the specified sample is a fixture result, not game evidence.
import {createBoardActions} from '../../engine/phase4-baseline/board-actions.mjs';
import {createP02} from '../../engine/phase4-baseline/p02-policy.mjs';
import {policyInput} from '../../engine/phase4-baseline/contract.mjs';
import {finiteDepthVisit} from './finite-depth-visit.mjs';
export function runFixedVisit({board,startStation,target,seed,sampleAt,cap,maxDepth=5,maxNodes=1000,policy}){
 const tick=x=>Number.isSafeInteger(x)&&x>=0;
 const stations=board?.input?.stations;
 if(!Array.isArray(stations)||stations.length!==4||!stations.includes(startStation)||!stations.includes(target)||
    ![seed,sampleAt,cap,maxDepth,maxNodes].every(tick)||seed>0xffffffff||!sampleAt||sampleAt>=cap||
    !['P02','C1'].includes(policy))throw new TypeError('fixed visit fixture');
 const actions=createBoardActions(board),p02=createP02(board.input,{});
 let at=0,stationId=startStation,context={kind:'initial',arrivedAt:0},rng=seed;
 const trace=[];
 while(at<sampleAt){
   const rows=actions.candidates({position:{mode:'station',stationId,readyAt:at},context,at,start:0,cap:sampleAt,waitSeconds:1});
   const input=policyInput({teamId:'A',role:'runner',at,ownPosition:{mode:'station',stationId,readyAt:at},
     publishedLocations:[],actionHints:rows.map(r=>r.hint)});
   const estimates=rows.map(r=>({actionId:r.hint.actionId,stationId:r.stationId,readyAt:r.readyAt}));
   const base=p02.choose(input,estimates,rng);
   const search=policy==='C1'?finiteDepthVisit({root:{stationId,context},at,deadline:sampleAt,cap,target,
     actions,maxDepth,maxNodes,fallbackActionId:base.actionId}):null;
   const chosen=rows.find(r=>r.hint.actionId===(search?.actionId??base.actionId));
   if(!chosen)throw Error('illegal selection');
   trace.push({at,stationId,baseline:base.actionId,chosen:chosen.hint.actionId,reason:search?.reason??'baseline',rng:base.rng});
   const last=chosen.plan.at(-1);
   rng=base.rng;at=chosen.readyAt;stationId=chosen.stationId;
   if(last)context=last.kind==='walk'?{kind:'walk',arrivedAt:at}:{kind:'alight',arrivedAt:at,platformId:last.platform};
 }
 return {policy,seed,stationId,at,achieved:stationId===target,trace};
}
