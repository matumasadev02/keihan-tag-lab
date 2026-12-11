import {convertRegionHistory} from './public-region-history.mjs';
import {validateFixtureCatalogue} from './m1-public-pipeline.mjs';
import {createPublicVisitVerifier} from './board-observation-policy.mjs';
import {earliestEventVisits} from './event-visit.mjs';
import {commonCommittedVisits} from './committed-visits.mjs';
import {createBoardActions} from '../../engine/phase4-baseline/board-actions.mjs';
import {scoreFixtureCandidates} from './m2-score-sensitivity.mjs';
import {selectScoredFixture} from './m2-selector.mjs';
// Four-station synthetic board only. Frames must already be authorized.
// Individual earliest visit times are proxies, not a common-policy duration.
export function proposeVerifiedVisit({board,at,start=0,deadline,cap,slot,seed,method,weights,targetDifficulty,initialStations,
 inningId,runner,regions,frames,pois,templates,waitSeconds=1,maxStates=10000,maxSets=10000,strictInterior=false,includeDiagnostics=false,reuseMetrics=true,maxStations=4,maxMetricQueries=10000,eventMode=false,maxTotalNodes=640000,maxTotalSets=640000,optimize=false,longVisitMode=false,maxMetricNodes=10000}){
 const tick=x=>Number.isSafeInteger(x)&&x>=0;
 if(typeof longVisitMode!=='boolean'||longVisitMode&&!eventMode||typeof optimize!=='boolean'||typeof eventMode!=='boolean'||typeof reuseMetrics!=='boolean'||typeof includeDiagnostics!=='boolean'||typeof strictInterior!=='boolean'||strictInterior&&deadline-at<2||![at,deadline,cap,slot,maxStates,maxSets,targetDifficulty,maxMetricQueries,maxTotalNodes,maxTotalSets,maxMetricNodes].every(tick)||at>=deadline||deadline>=cap||deadline-at>(longVisitMode?600:30)||!maxStates||!maxSets||!maxMetricQueries||!maxMetricNodes||!maxTotalNodes||!maxTotalSets||targetDifficulty>1000||!Array.isArray(weights)||weights.length!==3)throw new TypeError('verified slot');
 const stations=validateFixtureCatalogue({board,pois,templates,maxStations});
 if(templates.length>64)throw new RangeError('template limit');
 const empty=selectScoredFixture({candidates:[],weights,seed,method});
 const none=(internalStatus,diagnostics=null)=>({nextSeed:empty.nextSeed,internalStatus,publicOutput:{slot,at,proposal:null},...(includeDiagnostics?{diagnostics}:{})});
 const history=convertRegionHistory({inningId,runner,at,start,absolute:true,stations,regions,frames,maxStations});
 const common={board,at,start,deadline,cap,initialStations,history,waitSeconds,maxStates,maxSets,maxStations,eventMode,optimize,longVisitMode};
 const verifier=createPublicVisitVerifier(common),roots=verifier.enumeration;
 if(roots.kind!=='enumerated')return none(roots.kind,eventMode?{stage:'public-roots',rootDiagnostics:verifier.rootDiagnostics}:null);
 const actions=createBoardActions(board),stateIds=roots.roots.map(s=>JSON.stringify(s)),metrics=[];
 const reachCache=new Map();let metricQueries=0,totalNodes=0,totalSets=0,metricNodes=0;
 const earliestCache=new Map();
 function longEarliest(root,targets){
   const k=JSON.stringify(root);
   if(!earliestCache.has(k)){
     if(metricNodes>=maxMetricNodes||metricQueries>=maxMetricQueries)return null;
     metricQueries++;
     const r=earliestEventVisits({root,at,start,cap,deadline:deadline-(strictInterior?1:0),earliestVisitAt:at+(strictInterior?1:0),actions,waitSeconds,maxNodes:maxMetricNodes-metricNodes});
     metricNodes+=r.nodes;
     if(r.kind!=='complete')return null;
     earliestCache.set(k,r.times);
   }
   return Math.min(...targets.map(s=>earliestCache.get(k).get(s)??Infinity))-at;
 }
 const failedAt=stage=>eventMode?{stage,rootDiagnostics:verifier.rootDiagnostics,rootCount:stateIds.length,metricQueries,totalNodes,totalSets,...(longVisitMode?{metricNodes}:{})}:null;
 function reaches(root,d,targets){
   const key=JSON.stringify([root,d]);
   if(reuseMetrics&&reachCache.has(key))return targets.some(t=>reachCache.get(key).has(t));
   if(metricQueries>=maxMetricQueries)return null;
   metricQueries++;
   const r=commonCommittedVisits({at,start,deadline:d,cap,stations,roots:[root],targets:reuseMetrics?stations:targets,actions,waitSeconds,maxStations});
   const set=new Set(r.candidates);
   if(reuseMetrics)reachCache.set(key,set);
   return targets.some(t=>set.has(t));
 }
 for(const t of [...templates].sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0)){
   const targets=[...new Set(t.kind==='visit-any'?t.stationIds:pois.filter(p=>p.confirmed&&p.attribute===t.attribute).map(p=>p.stationId))].sort();
   if(!targets.length)continue;
   const nodeBudget=Math.min(maxStates,maxTotalNodes-totalNodes),setBudget=Math.min(maxSets,maxTotalSets-totalSets);
   if(nodeBudget<=0||setBudget<=0)return none('budget-exhausted',failedAt('total-verification-budget'));
   const checked=verifier.check({deadline,targets,maxStates:nodeBudget,maxSets:setBudget,...(strictInterior?{earliestVisitAt:at+1,deadline:deadline-1}:{})});
   totalNodes+=checked.nodes;totalSets+=checked.expanded;
   if(checked.kind==='budget-exhausted')return none(checked.kind,failedAt('candidate-verification'));
   if(checked.kind!=='feasible')continue;
   const times=[];
   for(const root of roots.roots){
     const alreadyThere=['station','waiting','transfer'].includes(root.mode)&&targets.includes(root.stationId);
     // Staying at a target is legal until the next tick; waiting is not movement.
     let seconds=alreadyThere?(strictInterior?1:0):null;
     if(seconds===null&&longVisitMode){
       seconds=longEarliest(root,targets);
       if(seconds===null)return none('budget-exhausted',failedAt('metric-node-budget'));
       if(!Number.isFinite(seconds))return none('metric-unavailable',failedAt('metric-unavailable'));
     }
     if(seconds===null){
       for(let d=at+1;d<=deadline-(strictInterior?1:0);d++){
         const reached=reaches(root,d,targets);
         if(reached===null)return none('budget-exhausted',failedAt('metric-query-budget'));
         if(reached){seconds=d-at;break;}
       }
     }
     if(seconds===null)return none('metric-unavailable',failedAt('metric-unavailable'));
     times.push({stateId:JSON.stringify(root),seconds,requiresMove:!alreadyThere});
   }
   metrics.push({id:t.id,times});
 }
 const scored=scoreFixtureCandidates({stateIds,candidates:metrics,window:deadline-at,targetDifficulty});
 const diagnostics={rootCount:stateIds.length,scored,metricQueries,...(eventMode?{totalNodes,totalSets,rootDiagnostics:verifier.rootDiagnostics,...(longVisitMode?{metricNodes}:{})}:{})};
 const draw=selectScoredFixture({candidates:scored,weights,seed,method});
 const selected=templates.find(t=>t.id===draw.selectedId);
 if(!selected)return none('no-verified-candidate',diagnostics);
 const proposal={templateId:selected.id,kind:selected.kind,deadline,
   ...(selected.kind==='attribute'?{attribute:selected.attribute}:{stationIds:[...selected.stationIds].sort()})};
 return {nextSeed:draw.nextSeed,internalStatus:'proposed',publicOutput:{slot,at,proposal},...(includeDiagnostics?{diagnostics}:{})};
}
