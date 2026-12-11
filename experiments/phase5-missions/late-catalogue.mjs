import {createBoardActions} from '../../engine/phase4-baseline/board-actions.mjs';
import {createPublicVisitVerifier} from './board-observation-policy.mjs';
import {earliestEventVisits} from './event-visit.mjs';
// Necessary individual reachability only; caller MUST run sufficient verifier.
// No actual player position, no evidence, no random draws.
export function buildLateCatalogue({board,at,start,cap,deadline,initialStations,history,waitSeconds,maxStations=59,maxStates=10000,maxMetricNodes=10000,maxTemplates=10}){
 if(!Number.isSafeInteger(maxTemplates)||maxTemplates<1||maxTemplates>10||!Number.isSafeInteger(maxMetricNodes)||maxMetricNodes<1||deadline-at<2||deadline-at>600||deadline>=cap)throw new TypeError('catalogue bounds');
 const verifier=createPublicVisitVerifier({board,at,start,cap,initialStations,history,waitSeconds,maxStations,maxStates,eventMode:true,optimize:true,longVisitMode:true});
 const {kind,roots}=verifier.enumeration;
 if(kind!=='enumerated')return {kind,templates:[],rootCount:0,metricNodes:0};
 const actions=createBoardActions(board),times=[];
 let metricNodes=0;
 for(const root of roots){
   if(metricNodes>=maxMetricNodes)return {kind:'budget-exhausted',templates:[],rootCount:roots.length,metricNodes};
   const r=earliestEventVisits({root,at,start,cap,deadline:deadline-1,earliestVisitAt:at+1,actions,waitSeconds,maxNodes:maxMetricNodes-metricNodes});
   metricNodes+=r.nodes;
   if(r.kind!=='complete')return {kind:r.kind,templates:[],rootCount:roots.length,metricNodes};
   times.push(r.times);
 }
 const stations=[...board.competitionStations].sort(),ranked=[];
 let bestCoverage=0;
 for(let i=0;i<stations.length;i++)for(let j=i;j<stations.length;j++){
   const ids=i===j?[stations[i]]:[stations[i],stations[j]];
   const visits=times.map(m=>Math.min(...ids.map(s=>m.get(s)??Infinity)));
   const coverage=visits.filter(Number.isFinite).length;
   bestCoverage=Math.max(bestCoverage,coverage);
   if(coverage===roots.length)ranked.push({ids,worst:Math.max(...visits)-at});
 }
 ranked.sort((a,b)=>a.worst-b.worst||a.ids.length-b.ids.length||JSON.stringify(a.ids).localeCompare(JSON.stringify(b.ids),'en'));
 return {kind:'complete',rootCount:roots.length,metricNodes,necessaryCandidates:ranked.length,bestCoverage,templates:ranked.slice(0,maxTemplates).map(({ids})=>({id:'visit-'+ids.join('+'),kind:'visit-any',stationIds:ids}))};
}
