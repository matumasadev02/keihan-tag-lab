// Research fixture only. Roots are externally enumerated possible committed states,
// never the actual hidden state. Moving roots contain the committed off-train
// destination, not an arbitrary next stop. The fixture must establish legal
// commitments, complete coverage and permitted actions; this is not a live
// estimator or a real safety/evidence check.
import {commonVisits as stationVisits} from './common-visits.mjs';
function committedVisits({at,start=0,deadline,cap,stations,roots,targets,actions,waitSeconds=1,maxStations=4,commonVisits}){
 const tick=x=>Number.isSafeInteger(x)&&x>=0;
 const keys=(x,ks)=>x&&Object.keys(x).length===ks.length&&ks.every(k=>Object.hasOwn(x,k));
 const ids=new Set(stations);
 if(![at,start,deadline,cap,waitSeconds].every(tick)||start>at||!waitSeconds||at>=deadline||deadline>=cap||
    ids.size!==stations.length||![4,16,32,59].includes(maxStations)||stations.length<4||stations.length>maxStations||!Array.isArray(roots)||!Array.isArray(targets)||
    new Set(targets).size!==targets.length||targets.some(t=>!ids.has(t))||typeof commonVisits!=='function')
   throw new TypeError('committed fixture scope');
 const context=(c,until)=>c&&['initial','walk','alight'].includes(c.kind)&&tick(c.arrivedAt)&&c.arrivedAt<=until&&
   (c.kind==='alight'?keys(c,['kind','arrivedAt','platformId'])&&typeof c.platformId==='string'&&!!c.platformId:keys(c,['kind','arrivedAt']));
 for(const s of roots){
   if(s?.mode==='station'){
     if(!keys(s,['mode','stationId','context'])||!ids.has(s.stationId)||!context(s.context,at))throw new TypeError('station root');
   }else if(s?.mode==='waiting'||s?.mode==='transfer'){
     if(!keys(s,['mode','stationId','readyAt','context'])||!ids.has(s.stationId)||!tick(s.readyAt)||s.readyAt<=at||!context(s.context,at))throw new TypeError('waiting root');
   }else if(s?.mode==='walking'||s?.mode==='on-train'){
     const fields=['mode','fromStationId','toStationId','arrivalAt',...(s.mode==='on-train'?['platformId']:[])];
     if(!keys(s,fields)||!ids.has(s.fromStationId)||!ids.has(s.toStationId)||s.fromStationId===s.toStationId||
        !tick(s.arrivalAt)||s.arrivalAt<=at||(s.mode==='on-train'&&(typeof s.platformId!=='string'||!s.platformId)))
       throw new TypeError('committed root');
   }else throw new TypeError('root mode');
 }
 if(!roots.length)return {kind:'unknown',candidates:[]};
 let shared=new Set([...targets].sort());
 for(const s of roots){
   const stationary=['station','waiting','transfer'].includes(s.mode);
   const stationId=stationary?s.stationId:s.toStationId;
   const readyAt=s.mode==='station'?at:stationary?s.readyAt:s.arrivalAt;
   const c=stationary?s.context:s.mode==='walking'?{kind:'walk',arrivedAt:readyAt}:{kind:'alight',arrivedAt:readyAt,platformId:s.platformId};
   // A visit means station presence, not a validated mission achievement.
   // Waiting and transfer roots are already at a station; a moving root is not.
   let reached=new Set(stationary?[stationId]:[]);
   if(readyAt<=deadline)reached.add(stationId);
   if(readyAt<deadline){
     const result=commonVisits({at:readyAt,start,deadline,cap,stations,roots:[{stationId,context:c}],targets,actions,waitSeconds,maxStations});
     if(result.kind==='unknown')throw new Error('known fixture root lost');
     for(const t of result.candidates)reached.add(t);
   }
   shared=new Set([...shared].filter(t=>reached.has(t)));
 }
 return {kind:shared.size?'candidate-set':'no-common-candidate',candidates:[...shared]};
}
export function commonCommittedVisits(options){
 return committedVisits({...options,commonVisits:stationVisits});
}
