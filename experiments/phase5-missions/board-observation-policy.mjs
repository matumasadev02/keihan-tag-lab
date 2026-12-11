import {enumeratePublicRoots} from './public-history-roots.mjs';
import {createBoardActions} from '../../engine/phase4-baseline/board-actions.mjs';
import {createEventBelief} from '../phase5-policy/event-belief.mjs';
import {verifyEventVisit} from './event-visit.mjs';
import {checkObservationPolicy} from './observation-policy.mjs';
// A deliberately coarse own-observation model for a synthetic station visit.
// Visit success is observable and absorbing. No proof of actual game evidence.
export function checkBoardVisit({board,at,start=0,deadline,cap,initialStations,history,targets,waitSeconds=1,maxStates=10000,maxSets=10000,earliestVisitAt=at,maxStations=4,eventMode=false,optimize=false,longVisitMode=false}){
 const tick=x=>Number.isSafeInteger(x)&&x>=0;
 if(![at,deadline,cap,maxStates,maxSets].every(tick)||!tick(earliestVisitAt)||earliestVisitAt<at||earliestVisitAt>deadline||at>=deadline||deadline>=cap||deadline-at>(longVisitMode?600:30)||!maxStates||!maxSets||
    !Array.isArray(targets)||!targets.length||new Set(targets).size!==targets.length||targets.some(x=>!board?.input?.stations?.includes(x)))throw new TypeError('visit fixture');
 const verifier=createPublicVisitVerifier({board,at,start,cap,initialStations,history,waitSeconds,maxStates,maxStations,eventMode,optimize,longVisitMode});
 return verifier.check({deadline,targets,earliestVisitAt,maxStates,maxSets});
}
// One authorized history, one exhaustive support; no external root injection.
export function createPublicVisitVerifier({board,at,start=0,cap,initialStations,history,waitSeconds=1,maxStates=10000,maxStations=4,eventMode=false,optimize=false,longVisitMode=false}){
 if(typeof eventMode!=='boolean'||typeof optimize!=='boolean'||typeof longVisitMode!=='boolean'||longVisitMode&&!eventMode)throw new TypeError('event mode');
 let rootDiagnostics=null;
 const enumeration=eventMode?eventRoots():enumeratePublicRoots({board,at,start,cap,initialStations,history,waitSeconds,maxStates,maxStations});
 function eventRoots(){
   const r=createEventBelief({board,start,cap,initialStations,waitSeconds,maxStates,maxStations}).estimate({at,history});
   rootDiagnostics={kind:r.kind,expanded:r.expanded,boundaries:r.boundaries,rootCount:r.distribution.length};
   return r.kind==='estimated-belief'?{kind:'enumerated',roots:r.distribution.map(x=>x.state)}:{kind:r.kind,roots:[]};
 }
 const actions=createBoardActions(board);
 const maxBuffer=Math.max(...Object.values(board.input.buffers));
 const reverse=new Map(board.input.stations.map(s=>[s,new Map()]));
 if(optimize){
   const addEdge=(a,b,d)=>{const row=reverse.get(b);row.set(a,Math.min(row.get(a)??Infinity,d));};
   for(const w of board.input.walks)addEdge(w.fromStationId,w.toStationId,w.duration);
   for(const tr of board.input.trips)for(let i=0;i<tr.stops.length;i++)if(tr.stops[i].canBoard)for(let j=i+1;j<tr.stops.length;j++)if(tr.stops[j].canAlight)addEdge(tr.stops[i].stationId,tr.stops[j].stationId,tr.stops[j].arrival-tr.stops[i].departure);
 }
 function lowerBounds(targets){
   const dist=new Map(board.input.stations.map(s=>[s,Infinity])),done=new Set();
   for(const s of targets)dist.set(s,0);
   for(;;){let u=null,best=Infinity;for(const [s,d] of dist)if(!done.has(s)&&d<best){u=s;best=d;}
     if(u===null)break;done.add(u);
     for(const [v,d] of reverse.get(u))if(best+d<dist.get(v))dist.set(v,best+d);
   }return dist;
 }
 return {enumeration:structuredClone(enumeration),rootDiagnostics,check:({deadline,targets,earliestVisitAt=at,maxStates:nodeBudget=maxStates,maxSets=10000})=>check({deadline,targets,earliestVisitAt,maxStates:nodeBudget,maxSets})};
 function check({deadline,targets,earliestVisitAt,maxStates,maxSets}){
 const tick=x=>Number.isSafeInteger(x)&&x>=0;
 if(![deadline,earliestVisitAt,maxStates,maxSets].every(tick)||at>=deadline||deadline>=cap||deadline-at>(longVisitMode?600:30)||earliestVisitAt<at||earliestVisitAt>deadline||!maxStates||!maxSets||!Array.isArray(targets)||!targets.length||new Set(targets).size!==targets.length||targets.some(x=>!board.input.stations.includes(x)))throw new TypeError('visit fixture');
 if(enumeration.kind!=='enumerated')return {kind:enumeration.kind,nodes:0,expanded:0};
 const nodes=new Map(),queue=[],wanted=new Set(targets);
 const stationary=s=>['station','waiting','transfer'].includes(s.mode);
 const bound=optimize?lowerBounds(targets):null;
 const impossible=(s,t)=>bound!==null&&(stationary(s)?t+bound.get(s.stationId)>deadline:s.arrivalAt+bound.get(s.toStationId)>deadline);
 // Once every boarding buffer has elapsed, the hidden arrival context
 // cannot affect current or future legal decisions until the next movement.
 const canonical=(s,t)=>optimize&&s.context&&t-s.context.arrivedAt>=maxBuffer?{...s,context:{kind:'initial',arrivedAt:start}}:s;
 if(optimize&&enumeration.roots.some(s=>impossible(s,at)))return {kind:'infeasible',nodes:0,expanded:0};
 if(longVisitMode)return verifyEventVisit({roots:enumeration.roots,at,start,cap,deadline,earliestVisitAt,targets,actions,waitSeconds,maxStates,maxSets,canonical,impossible});
 const add=(raw,t)=>{
   const s=canonical(raw,t);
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
   if(n.goal||t===deadline||impossible(s,t))continue;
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
}
