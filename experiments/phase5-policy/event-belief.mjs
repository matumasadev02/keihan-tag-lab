import {createBoardActions} from '../../engine/phase4-baseline/board-actions.mjs';
import {validatePublicObservation} from '../phase5-missions/public-history-roots.mjs';
const tick=x=>Number.isSafeInteger(x)&&x>=0;
const stationary=s=>['station','waiting','transfer'].includes(s.mode);
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const key=s=>JSON.stringify(s);
// Separate research estimator. Uniform legal-action assumption, exact scheduled
// commitments, no observed truth. Count decision-state expansions, not seconds.
export function createEventBelief({board,start=0,cap,initialStations,waitSeconds=1,maxStations=4,maxStates=10000,aggregateContext=false}){
 const fixed=structuredClone(board),stations=fixed.input.stations;
 if(typeof aggregateContext!=='boolean'||![4,16,32,59].includes(maxStations)||stations.length<4||stations.length>maxStations||new Set(stations).size!==stations.length||
   ![start,cap,waitSeconds,maxStates].every(tick)||cap<=start||cap-start>1800||cap>fixed.input.horizon||!waitSeconds||!maxStates||
   !Array.isArray(initialStations)||!initialStations.length||new Set(initialStations).size!==initialStations.length||initialStations.some(s=>!stations.includes(s)))throw new TypeError('event belief scope');
 const initial=[...initialStations].sort(),actions=createBoardActions(fixed);
 let checkpoint=null;
 const maxBuffer=Math.max(...Object.values(fixed.input.buffers));
 // Only for probability forecasts, never for the exhaustive M2 root set.
 const normalize=(s,t)=>aggregateContext&&s.context&&t-s.context.arrivedAt>=maxBuffer?{...s,context:{kind:'initial',arrivedAt:start}}:s;
 function add(map,state,mass){
   const k=key(state),old=map.get(k);
   map.set(k,{state,mass:(old?.mass??0)+mass});
 }
 function advance(s,t){
   if(['waiting','transfer'].includes(s.mode)&&s.readyAt===t)return {mode:'station',stationId:s.stationId,context:{...s.context}};
   if(['walking','on-train'].includes(s.mode)&&s.arrivalAt===t)return {mode:'station',stationId:s.toStationId,context:s.mode==='walking'?{kind:'walk',arrivedAt:t}:{kind:'alight',arrivedAt:t,platformId:s.platformId}};
   return s;
 }
 function estimate({at,history}){
   if(!tick(at)||at<start||at>=cap||!Array.isArray(history))throw new TypeError('event belief clock');
   const obs=new Map(),canonical=new Map();
   for(const row of history){
     validatePublicObservation(row,stations,at);
     if(row.observedAt<start)throw new TypeError('observation before inning');
     if(row.stations===null)continue;
     const r={observedAt:row.observedAt,publishedAt:row.publishedAt,stations:[...row.stations].sort()};
     canonical.set(JSON.stringify(r),r);
   }
   for(const r of canonical.values()){
     const list=obs.get(r.observedAt)??[];list.push(new Set(r.stations));obs.set(r.observedAt,list);
   }
   const canResume=checkpoint&&at>=checkpoint.at&&[...checkpoint.keys].every(k=>canonical.has(k))&&
     [...canonical].every(([k,r])=>checkpoint.keys.has(k)||r.observedAt>=checkpoint.at);
   let t=canResume?checkpoint.at:start,expanded=canResume?checkpoint.expanded:0,work=0,boundaries=0;
   let states=new Map();
   if(canResume)for(const r of checkpoint.distribution)add(states,structuredClone(r.state),r.mass);
   else for(const stationId of initial)add(states,{mode:'station',stationId,context:{kind:'initial',arrivedAt:start}},1/initial.length);
   const reused=!!canResume;
   const fail=kind=>({kind,distribution:[],expanded,work,boundaries,reused});
   for(;;){
     boundaries++;
     if(states.size>maxStates)return fail('budget-exhausted');
     const constraints=obs.get(t)??[];
     for(const [k,r] of states)if(!constraints.every(set=>stationary(r.state)&&set.has(r.state.stationId)))states.delete(k);
     const mass=[...states.values()].reduce((sum,r)=>sum+r.mass,0);
     if(!(mass>0)||!Number.isFinite(mass))return fail('zero-likelihood');
     for(const r of states.values())r.mass/=mass;
     if(t===at){
       const distribution=[...states.entries()].sort((a,b)=>cmp(a[0],b[0])).map(x=>x[1]);
       checkpoint={at,expanded,distribution:structuredClone(distribution),keys:new Set(canonical.keys())};
       return {kind:'estimated-belief',distribution,expanded,work,boundaries,reused};
     }
     const next=new Map();
     for(const {state:s,mass:p} of states.values()){
       if(s.mode!=='station'){add(next,s,p);continue;}
       if(expanded>=maxStates)return fail('budget-exhausted');
       expanded++;work++;
       const rows=actions.candidates({position:{mode:'station',stationId:s.stationId,readyAt:t},context:s.context,at:t,start,cap,waitSeconds});
       for(const r of rows){
         const last=r.plan.at(-1);
         const u=!last?{mode:'waiting',stationId:s.stationId,readyAt:r.readyAt,context:{...s.context}}:last.kind==='walk'?
           {mode:'walking',fromStationId:s.stationId,toStationId:r.stationId,arrivalAt:r.readyAt}:last.kind==='alight'?
           {mode:'on-train',fromStationId:s.stationId,toStationId:r.stationId,arrivalAt:r.readyAt,platformId:last.platform}:null;
         if(!u)throw new TypeError('unsupported action');
         const share=p/rows.length;
         if(!(share>0))return fail('numeric-underflow');
         add(next,u,share);
         if(next.size>maxStates)return fail('budget-exhausted');
       }
     }
     let boundary=at;
     for(const r of next.values())boundary=Math.min(boundary,r.state.readyAt??r.state.arrivalAt);
     for(const observedAt of obs.keys())if(observedAt>t)boundary=Math.min(boundary,observedAt);
     if(!tick(boundary)||boundary<=t)throw new Error('nonadvancing event clock');
     states=new Map();
     for(const {state,mass:p} of next.values())add(states,normalize(advance(state,boundary),boundary),p);
     t=boundary;
   }
 }
 // Forecasts use only the history available at the decision time.
 // Restore the current checkpoint even if a forecast fails or throws.
 function forecast({at,history,forecastTimes}){
   if(!Array.isArray(forecastTimes)||!forecastTimes.length||forecastTimes.some(t=>!tick(t)||t<at||t>=cap))throw new TypeError('event forecast clock');
   const current=estimate({at,history}),saved=checkpoint;
   const times=[...new Set(forecastTimes)].sort((a,b)=>a-b);
   try{
     const results=[];
     let failed=current.kind==='estimated-belief'?null:current;
     for(const time of times){
       const result=failed??(time===at?current:estimate({at:time,history}));
       if(result.kind!=='estimated-belief')failed=result;
       results.push({at:time,result});
     }
     return {current,results};
   }finally{checkpoint=saved;}
 }
 return Object.freeze({estimate,forecast});
}
