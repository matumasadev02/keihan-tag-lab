import {enumeratePublicRoots} from './public-history-roots.mjs';
import {createBoardActions} from '../../engine/phase4-baseline/board-actions.mjs';
import {checkObservationPolicy} from './observation-policy.mjs';
// A deliberately coarse own-observation model for a synthetic station visit.
// Visit success is observable and absorbing. No proof of actual game evidence.
export function checkBoardVisit({board,at,start=0,deadline,cap,initialStations,history,targets,waitSeconds=1,maxStates=10000,maxSets=10000,earliestVisitAt=at,maxStations=4}){
 const tick=x=>Number.isSafeInteger(x)&&x>=0;
 if(![at,deadline,cap,maxStates,maxSets].every(tick)||!tick(earliestVisitAt)||earliestVisitAt<at||earliestVisitAt>deadline||at>=deadline||deadline>=cap||deadline-at>30||!maxStates||!maxSets||
    !Array.isArray(targets)||!targets.length||new Set(targets).size!==targets.length||targets.some(x=>!board?.input?.stations?.includes(x)))throw new TypeError('visit fixture');
 const enumeration=enumeratePublicRoots({board,at,start,cap,initialStations,history,waitSeconds,maxStates,maxStations});
 if(enumeration.kind!=='enumerated')return {kind:enumeration.kind,nodes:0,expanded:0};
 const actions=createBoardActions(board),nodes=new Map(),queue=[],wanted=new Set(targets);
 const stationary=s=>['station','waiting','transfer'].includes(s.mode);
 const add=(s,t)=>{
   const key=JSON.stringify([t,s]);
   if(!nodes.has(key)){
     if(nodes.size>=maxStates)return null;
     const goal=t>=earliestVisitAt&&stationary(s)&&wanted.has(s.stationId);
     // Do not assume the player knows the internal arrival context.
     const observation=goal?'visited':JSON.stringify([s.mode,stationary(s)?s.stationId:null]);
     nodes.set(key,{id:key,observation,goal,actions:[]});
     queue.push({key,s,t});
   }
   return key;
 };
 const roots=[];
 for(const s of enumeration.roots){const k=add(s,at);if(k===null)return {kind:'budget-exhausted',nodes:nodes.size,expanded:0};roots.push(k);}
 function advance(s,t){
   if(['waiting','transfer'].includes(s.mode)&&s.readyAt===t)return {mode:'station',stationId:s.stationId,context:s.context};
   if(['walking','on-train'].includes(s.mode)&&s.arrivalAt===t)return {mode:'station',stationId:s.toStationId,context:s.mode==='walking'?{kind:'walk',arrivedAt:t}:{kind:'alight',arrivedAt:t,platformId:s.platformId}};
   return s;
 }
 for(let i=0;i<queue.length;i++){
   const {key,s,t}=queue[i],n=nodes.get(key);
   if(n.goal||t===deadline)continue;
   const rows=s.mode==='station'?actions.candidates({position:{mode:'station',stationId:s.stationId,readyAt:t},context:s.context,at:t,start,cap:deadline,waitSeconds}):null;
   const next=rows?rows.map(r=>{
     const last=r.plan.at(-1);
     if(!last)return [r.hint.actionId,{mode:'waiting',stationId:s.stationId,readyAt:r.readyAt,context:s.context}];
     if(last.kind==='walk')return [r.hint.actionId,{mode:'walking',fromStationId:s.stationId,toStationId:r.stationId,arrivalAt:r.readyAt}];
     if(last.kind==='alight')return [r.hint.actionId,{mode:'on-train',fromStationId:s.stationId,toStationId:r.stationId,arrivalAt:r.readyAt,platformId:last.platform}];
     throw new TypeError('fixture action');
   }):[['continue-commitment',s]];
   for(const [id,p] of next){
     const k=add(advance(p,t+1),t+1);
     if(k===null)return {kind:'budget-exhausted',nodes:nodes.size,expanded:0};
     n.actions.push({id,next:[k]});
   }
 }
 const result=checkObservationPolicy({nodes:[...nodes.values()],roots:[...new Set(roots)],horizon:deadline-at,maxSets});
 return {...result,nodes:nodes.size};
}
