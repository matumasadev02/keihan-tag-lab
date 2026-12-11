import {validatePublicRootInputs,validatePublicObservation} from '../phase5-missions/public-history-roots.mjs';
// Explicit uniform prior over public initial stations and uniform legal-action
// assumption. This is a hypothetical distribution, not measured opponent behavior.
const tick=x=>Number.isSafeInteger(x)&&x>=0;
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const stationary=s=>['station','waiting','transfer'].includes(s.mode);
export function estimatePublicBelief(options){return estimatePublicBeliefBatch({...options,forecastTimes:[options.at]}).results[0].result;}
// Replay once over only the information published by at. Each snapshot retains
// the same cumulative expansion budget as an independent replay.
export function estimatePublicBeliefBatch({board,at,start=0,cap,initialStations,history,waitSeconds=1,maxStates=10000,maxStations=4,forecastTimes}){
 if(!tick(at)||at<start||at>=cap||!Array.isArray(history))throw new TypeError('belief clock');
 if(!Array.isArray(forecastTimes)||!forecastTimes.length||forecastTimes.some(t=>!tick(t)||t<at||t>=cap))throw new TypeError('forecast clock');
 const times=[...new Set(forecastTimes)].sort((a,b)=>a-b),last=times.at(-1),results=[];
 const {stations,actions}=validatePublicRootInputs({board,start,cap,initialStations,waitSeconds,maxStates,maxStations});
 const obs=new Map();
 for(const o of history){
   validatePublicObservation(o,stations,at);
   if(o.observedAt<start)throw new TypeError('observation before inning');
   if(o.stations!==null){const a=obs.get(o.observedAt)??[];a.push(new Set(o.stations));obs.set(o.observedAt,a);}
 }
 let states=new Map(),expanded=0;
 const add=(map,state,mass)=>{
   const key=JSON.stringify(state),old=map.get(key);
   map.set(key,{state,mass:(old?.mass??0)+mass});
 };
 const finish=()=>({results,expanded});
 const fail=kind=>{for(const t of times.slice(results.length))results.push({at:t,result:{kind,distribution:[],expanded}});return finish();};
 for(const stationId of [...initialStations].sort())add(states,{mode:'station',stationId,context:{kind:'initial',arrivedAt:start}},1/initialStations.length);
 for(let t=start;t<=last;t++){
   if(states.size>maxStates)return fail('budget-exhausted');
   const constraints=obs.get(t)??[];
   for(const [k,r] of states)if(!constraints.every(set=>stationary(r.state)&&set.has(r.state.stationId)))states.delete(k);
   const mass=[...states.values()].reduce((sum,r)=>sum+r.mass,0);
   if(!(mass>0)||!Number.isFinite(mass))return fail('zero-likelihood');
   for(const r of states.values())r.mass/=mass;
   if(times.includes(t))results.push({at:t,result:{kind:'estimated-belief',distribution:[...states.entries()].sort((a,b)=>cmp(a[0],b[0])).map(x=>({...x[1]})),expanded}});
   if(t===last)return finish();
   const next=new Map();
   for(const {state:s,mass:p} of states.values()){
     if(++expanded>maxStates){expanded=maxStates;return fail('budget-exhausted');}
     let successors;
     if(s.mode==='station'){
       const rows=actions.candidates({position:{mode:'station',stationId:s.stationId,readyAt:t},context:s.context,at:t,start,cap,waitSeconds});
       successors=rows.map(r=>{
         const last=r.plan.at(-1);
         if(!last)return {mode:'waiting',stationId:s.stationId,readyAt:r.readyAt,context:{...s.context}};
         if(last.kind==='walk')return {mode:'walking',fromStationId:s.stationId,toStationId:r.stationId,arrivalAt:r.readyAt};
         if(last.kind==='alight')return {mode:'on-train',fromStationId:s.stationId,toStationId:r.stationId,arrivalAt:r.readyAt,platformId:last.platform};
         throw new TypeError('unsupported action');
       });
     }else successors=[s];
     for(let u of successors){
       if(['waiting','transfer'].includes(u.mode)&&u.readyAt===t+1)u={mode:'station',stationId:u.stationId,context:{...u.context}};
       else if(['walking','on-train'].includes(u.mode)&&u.arrivalAt===t+1)u={mode:'station',stationId:u.toStationId,context:u.mode==='walking'?{kind:'walk',arrivedAt:t+1}:{kind:'alight',arrivedAt:t+1,platformId:u.platformId}};
       const share=p/successors.length;
       if(!(share>0))return fail('numeric-underflow');
       add(next,u,share);
       if(next.size>maxStates)return fail('budget-exhausted');
     }
   }
   states=next;
 }
 throw Error('unreachable');
}
