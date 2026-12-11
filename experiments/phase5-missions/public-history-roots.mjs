// Exact finite enumeration for a synthetic four-station fixture with public
// initial station possibilities. Observations mean verified station presence
// before that tick's decision; unknown observations do not prune. This is NOT
// a general real GPS/region observation model or an actual-state estimator.
import {createBoardActions} from '../../engine/phase4-baseline/board-actions.mjs';
const tick=x=>Number.isSafeInteger(x)&&x>=0;
const keys=(x,ks)=>x&&Object.keys(x).length===ks.length&&ks.every(k=>Object.hasOwn(x,k));
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const key=s=>JSON.stringify(s);
function canonical(rows){
 const map=new Map(rows.map(s=>[key(s),s]));
 return [...map.entries()].sort((a,b)=>cmp(a[0],b[0])).map(x=>x[1]);
}
export function validatePublicRootInputs({board,start=0,cap,initialStations,waitSeconds=1,maxStates=10000,maxStations=4}){
 const stations=board?.input?.stations;
 if(!Array.isArray(stations)||![4,16,32,59].includes(maxStations)||stations.length<4||stations.length>maxStations||new Set(stations).size!==stations.length||
    ![start,cap,waitSeconds,maxStates].every(tick)||cap<=start||cap-start>120||cap>board.input.horizon||!waitSeconds||!maxStates||
    !Array.isArray(initialStations)||!initialStations.length||new Set(initialStations).size!==initialStations.length||
    initialStations.some(s=>!stations.includes(s)))throw new TypeError('public fixture scope');
 return {stations,actions:createBoardActions(board)};
}
export function validatePublicObservation(row,stations,at=Infinity){
   if(!keys(row,['observedAt','publishedAt','stations'])||!tick(row.observedAt)||!tick(row.publishedAt)||
      row.observedAt>row.publishedAt||row.publishedAt>at||
      (row.stations!==null&&(!Array.isArray(row.stations)||!row.stations.length||
       new Set(row.stations).size!==row.stations.length||row.stations.some(s=>!stations.includes(s)))))
     throw new TypeError('invalid public observation');
}
export function enumeratePublicRoots({board,at,start=0,cap,initialStations,history,waitSeconds=1,maxStates=10000,maxStations=4}){
 if(!tick(at)||at<start||at>=cap||!Array.isArray(history))throw new TypeError('public fixture clock/history');
 const {stations,actions}=validatePublicRootInputs({board,start,cap,initialStations,waitSeconds,maxStates,maxStations}),observed=new Map();
 for(const row of history){
   validatePublicObservation(row,stations,at);
   if(row.observedAt<start)throw new TypeError('observation before inning');
   if(row.stations!==null){
     const list=observed.get(row.observedAt)??[];
     list.push(new Set(row.stations));observed.set(row.observedAt,list);
   }
 }
 let roots=canonical(initialStations.map(stationId=>({mode:'station',stationId,context:{kind:'initial',arrivedAt:start}})));
 let expanded=0;
 for(let t=start;t<=at;t++){
   const constraints=observed.get(t)??[];
   roots=roots.filter(s=>constraints.every(set=>['station','waiting','transfer'].includes(s.mode)&&set.has(s.stationId)));
   if(!roots.length)return {kind:'inconsistent-public-history',roots:[]};
   if(t===at)return {kind:'enumerated',roots:canonical(roots)};
   const next=[];
   for(const s of roots){
     if(++expanded>maxStates)return {kind:'budget-exhausted',roots:[]};
     if(s.mode==='station'){
       const rows=actions.candidates({position:{mode:'station',stationId:s.stationId,readyAt:t},context:s.context,at:t,start,cap,waitSeconds});
       for(const row of rows){
         const last=row.plan.at(-1);
         if(!last)next.push({mode:'waiting',stationId:s.stationId,readyAt:row.readyAt,context:{...s.context}});
         else if(last.kind==='walk')next.push({mode:'walking',fromStationId:s.stationId,toStationId:row.stationId,arrivalAt:row.readyAt});
         else if(last.kind==='alight')next.push({mode:'on-train',fromStationId:s.stationId,toStationId:row.stationId,arrivalAt:row.readyAt,platformId:last.platform});
         else throw new TypeError('unsupported fixture action');
       }
     }else next.push(s);
   }
   // Commitments cannot be interrupted. At arrival/ready tick the next
   // observation is applied to the resulting ready station, before decisions.
   roots=canonical(next.map(s=>{
     if(s.mode==='waiting'||s.mode==='transfer')return s.readyAt===t+1?{mode:'station',stationId:s.stationId,context:{...s.context}}:s;
     if(s.mode==='walking'||s.mode==='on-train')return s.arrivalAt===t+1?{mode:'station',stationId:s.toStationId,context:s.mode==='walking'?{kind:'walk',arrivedAt:s.arrivalAt}:{kind:'alight',arrivedAt:s.arrivalAt,platformId:s.platformId}}:s;
     throw new TypeError('unexpected pending mode');
   }));
   if(roots.length>maxStates)return {kind:'budget-exhausted',roots:[]};
 }
 throw new Error('unreachable');
}
