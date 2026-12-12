// F8: research-only sufficient round-trip POI policy on public station support.
// No actual-player state is accepted by the public wrapper. Durations are explicit
// experiment assumptions, not confirmed physical access or geodata-derived guarantees.
import {createPublicVisitVerifier} from './board-observation-policy.mjs';
import {createBoardActions} from '../../engine/phase4-baseline/board-actions.mjs';
const tick=n=>Number.isSafeInteger(n)&&n>=0;
const stationary=s=>['station','waiting','transfer'].includes(s.mode);
const sortText=(a,b)=>a<b?-1:a>b?1:0;
const COMPONENTS=['exitSeconds','outboundSeconds','dwellSeconds','returnSeconds','reentrySeconds'];

export function compilePoiTimes(candidates,stationIds){
 if(!Array.isArray(candidates)||candidates.length>64||!Array.isArray(stationIds)||new Set(stationIds).size!==stationIds.length)throw new TypeError('candidate scope');
 const board=new Set(stationIds),ids=new Set(),byStation=new Map();
 for(const c of candidates){
   if(!c||typeof c.candidateId!=='string'||!c.candidateId||ids.has(c.candidateId)||c.missionEligible!==false||
      c.confirmed!==false||!Array.isArray(c.associations)||!c.associations.length)throw new TypeError('research candidate');
   ids.add(c.candidateId);
   const seen=new Set();
   for(const a of c.associations){
     if(!board.has(a.stationId)||seen.has(a.stationId)||a.missionEligible!==false)throw new TypeError('station association');
     seen.add(a.stationId);
     // Unknown routes are retained as unavailable. An explicit fixed assumption
     // must include BOTH directions and station access, never just one-way distance.
     if(a.status==='unknown'){
       if(a.times!==null)throw new TypeError('unknown duration');
       continue;
     }
     if(a.status!=='explicit-research-assumption'||typeof a.assumptionId!=='string'||!a.assumptionId||
        !a.times||Object.keys(a.times).length!==COMPONENTS.length||COMPONENTS.some(k=>!tick(a.times[k])||a.times[k]>600)||
        !a.times.dwellSeconds)throw new TypeError('explicit time assumptions required');
     const total=COMPONENTS.reduce((n,k)=>n+a.times[k],0);
     if(!Number.isSafeInteger(total)||total<=0)throw new TypeError('excursion duration');
     if(!byStation.has(a.stationId))byStation.set(a.stationId,[]);
     byStation.get(a.stationId).push({candidateId:c.candidateId,totalSeconds:total,assumptionId:a.assumptionId});
   }
 }
 for(const list of byStation.values())list.sort((a,b)=>a.totalSeconds-b.totalSeconds||sortText(a.candidateId,b.candidateId));
 return byStation;
}
function advance(s,t){
 if(['waiting','transfer'].includes(s.mode)&&s.readyAt===t)return {mode:'station',stationId:s.stationId,context:s.context};
 if(['walking','on-train'].includes(s.mode)&&s.arrivalAt===t)return {mode:'station',stationId:s.toStationId,context:s.mode==='walking'?{kind:'walk',arrivedAt:t}:{kind:'alight',arrivedAt:t,platformId:s.platformId}};
 return s;
}
function choices(s,t,{actions,start,cap,waitSeconds}){
 if(s.mode!=='station')return [['continue-commitment',s]];
 return actions.candidates({position:{mode:'station',stationId:s.stationId,readyAt:t},context:s.context,at:t,start,cap,waitSeconds}).map(r=>{
   const last=r.plan.at(-1);
   const p=!last?{mode:'waiting',stationId:s.stationId,readyAt:r.readyAt,context:s.context}:last.kind==='walk'?
     {mode:'walking',fromStationId:s.stationId,toStationId:r.stationId,arrivalAt:r.readyAt}:
     last.kind==='alight'?{mode:'on-train',fromStationId:s.stationId,toStationId:r.stationId,arrivalAt:r.readyAt,platformId:last.platform}:null;
   if(!p)throw new TypeError('unknown board action');
   return [r.hint.actionId,p];
 });
}
// Internal pure bounded solver. Input roots are the full public support, never a
// chosen actual root. A goal requires station mode (not waiting or transfer),
// a common excursion at that station, and sufficient time to finish AND return.
export function verifyPoiFromPublicRoots({roots,at,start,cap,deadline,earliestDeparture,actions,waitSeconds,maxStates,maxSets,byStation}){
 if(![at,start,cap,deadline,earliestDeparture,waitSeconds,maxStates,maxSets].every(tick)||start>at||
    at>earliestDeparture||earliestDeparture>=deadline||deadline>=cap||deadline-at>600||
    !maxStates||!maxSets||!waitSeconds||!Array.isArray(roots)||!(byStation instanceof Map))throw new TypeError('policy bounds');
 const seen=new Set(),memo=new Map(),budget=Symbol('budget');
 let expanded=0;
 function groups(states,t){
   const out=new Map();
   for(const s of states){
     const key=JSON.stringify(s),node=JSON.stringify([t,key]);
     if(!seen.has(node)){if(seen.size>=maxStates)throw budget;seen.add(node);}
     const obs=JSON.stringify([s.mode,stationary(s)?s.stationId:null]);
     if(!out.has(obs))out.set(obs,new Map());
     out.get(obs).set(key,s);
   }
   return [...out.values()].map(m=>[...m.entries()].sort((a,b)=>sortText(a[0],b[0])).map(x=>x[1]));
 }
 function commonExcursion(states,t){
   if(t<earliestDeparture||!states.length||!states.every(s=>s.mode==='station'&&s.stationId===states[0].stationId))return false;
   return (byStation.get(states[0].stationId)??[]).some(c=>t+c.totalSeconds<=deadline);
 }
 function win(states,t){
   const key=JSON.stringify([t,states]);
   if(memo.has(key))return memo.get(key);
   if(expanded>=maxSets)throw budget;
   expanded++;
   let result=commonExcursion(states,t);
   if(!result&&t<deadline){
     const rows=states.map(s=>{
       const a=choices(s,t,{actions,start,cap,waitSeconds}),m=new Map(a);
       if(m.size!==a.length)throw new TypeError('duplicate board action');
       return m;
     });
     for(const id of [...rows[0].keys()].sort(sortText)){
       if(!rows.every(r=>r.has(id)))continue;
       const pending=rows.map(r=>r.get(id));
       let next=deadline;
       if(earliestDeparture>t)next=Math.min(next,earliestDeparture);
       for(const s of pending){
         const n=s.readyAt??s.arrivalAt;
         if(!tick(n)||n<=t)throw new TypeError('invalid event clock');
         next=Math.min(next,n);
       }
       if(groups(pending.map(s=>advance(s,next)),next).every(g=>win(g,next))){result=true;break;}
     }
   }
   memo.set(key,result);
   return result;
 }
 try{
   const kind=!roots.length?'empty':!byStation.size?'no-time-qualified-candidate':groups(roots,at).every(g=>win(g,at))?'feasible-under-assumptions':'infeasible';
   return {kind,nodes:seen.size,expanded,missionEligible:false,publicProposal:null};
 }catch(e){
   if(e!==budget)throw e;
   return {kind:'budget-exhausted',nodes:seen.size,expanded,missionEligible:false,publicProposal:null};
 }
}

export function checkPoiTimePolicy(input){
 // Strict allowlist prevents accidental private state input.
 const allowed=new Set(['board','at','start','cap','deadline','initialStations','history','waitSeconds','maxStates','maxSets','candidates']);
 if(!input||Object.keys(input).some(k=>!allowed.has(k)))throw new TypeError('public input only');
 const {board,at,start=0,cap,deadline,initialStations,history,waitSeconds=1,maxStates=10000,maxSets=10000,candidates}=input;
 if(![at,start,cap,deadline,waitSeconds,maxStates,maxSets].every(tick)||start>at||deadline-at<3||deadline-at>600||deadline>=cap||
    !waitSeconds||!maxStates||!maxSets||maxStates>100000||maxSets>100000||!Array.isArray(board?.competitionStations)&&!(board?.competitionStations instanceof Set))throw new TypeError('public policy bounds');
 const stations=[...board.competitionStations];
 if(stations.length!==59||new Set(stations).size!==59)throw new TypeError('fixed 59 station board');
 const byStation=compilePoiTimes(candidates,stations);
 const verifier=createPublicVisitVerifier({board,at,start,cap,initialStations,history,waitSeconds,maxStates,maxStations:59,eventMode:true,optimize:false,longVisitMode:true});
 const enumeration=verifier.enumeration;
 const result=enumeration.kind==='enumerated'?verifyPoiFromPublicRoots({roots:enumeration.roots,at,start,cap,deadline:deadline-1,
    earliestDeparture:at+1,actions:createBoardActions(board),waitSeconds,maxStates,maxSets,byStation}):
    {kind:enumeration.kind,nodes:0,expanded:0,missionEligible:false,publicProposal:null};
 return {...result,rootCount:enumeration.roots.length,scope:'research-only',
    assumptions:['fixed explicit time components, round trip, same station return',
      'coarse own observations; no secret position or actual-state selection',
      'no hunter interference, permission, live access, or real-world eligibility']};
}
