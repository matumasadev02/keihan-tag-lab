import {convertRegionHistory} from './public-region-history.mjs';
import {enumeratePublicRoots} from './public-history-roots.mjs';
import {checkBoardVisit} from './board-observation-policy.mjs';
// Candidate availability on a fixed public history; not a closed-loop comparison.
export function compareCatalogueCoverage({board,at,deadline,cap,initialStations,history,maxStates=10000,maxSets=10000,waitSeconds=1}){
 const stations=[...board.competitionStations].sort();
 if(stations.length!==4||new Set(stations).size!==4||!Number.isSafeInteger(at)||!Number.isSafeInteger(deadline)||deadline-at<2||deadline>=cap)throw new TypeError('catalogue fixture');
 const common={board,at,cap,initialStations,history,maxStates,maxSets,waitSeconds};
 const roots=enumeratePublicRoots(common);
 if(roots.kind!=='enumerated')return {kind:roots.kind,rootCount:0,single:[],pairs:[]};
 const evaluate=targets=>{
   const status=checkBoardVisit({...common,targets,earliestVisitAt:at+1,deadline:deadline-1}).kind;
   // A candidate covering all current stationary roots requires no relocation
   // from those roots. This is a diagnostic, not a reward or rule.
   return {targets,status,stationaryCovered:roots.roots.filter(s=>['station','waiting','transfer'].includes(s.mode)&&targets.includes(s.stationId)).length};
 };
 const single=stations.map(s=>evaluate([s])),pairs=[];
 for(let i=0;i<stations.length;i++)for(let j=i+1;j<stations.length;j++)pairs.push(evaluate([stations[i],stations[j]]));
 return {kind:'evaluated',rootCount:roots.roots.length,single,pairs};
}
export function auditRecordedCatalogue({settings,inning}){
 const at=inningsAt(settings,inning);
 const history=convertRegionHistory({inningId:inning.inning,runner:inning.runner,start:inning.start,at:inning.start+at,stations:settings.board.input.stations,regions:settings.regionConfig.regions,frames:inning.regionNotices.filter(f=>f.slot<=inning.start+at).map(frame=>({inningId:inning.inning,frame}))});
 return compareCatalogueCoverage({board:settings.board,at,deadline:settings.researchLoop.deadlineOffset,cap:settings.clock.T,initialStations:settings.researchLoop.initialStations,history});
}
function inningsAt(settings,inning){
 const at=settings.researchLoop.issueOffset;
 if(!inning.researchProposalTrace||inning.researchProposalTrace.at!==at||settings.board.input.trips.length!==0)throw new TypeError('recorded walking slot');
 return at;
}
