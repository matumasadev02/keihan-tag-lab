import {buildLateCatalogue} from '../../experiments/phase5-missions/late-catalogue.mjs';
import {proposeVerifiedVisit} from '../../experiments/phase5-missions/verified-m2-pipeline.mjs';
import {convertRegionHistory} from '../../experiments/phase5-missions/public-region-history.mjs';
import {hunterPublicHistory} from '../../experiments/phase5-policy/hunter-public-history.mjs';
import {chooseEventAvoidance} from '../../experiments/phase5-policy/event-hunter-avoidance.mjs';
import {choosePublicAvoidance} from '../../experiments/phase5-policy/public-hunter-avoidance.mjs';
import {chooseRunnerVisit} from '../../experiments/phase5-policy/runner-visit-lookahead.mjs';
import {createEventBelief} from '../../experiments/phase5-policy/event-belief.mjs';
import {chooseEventBeliefAction} from '../../experiments/phase5-policy/event-belief-action.mjs';
import {createBoardActions} from './board-actions.mjs';
import {chooseBeliefAction} from '../../experiments/phase5-policy/belief-action.mjs';
// Explicit opt-in research setting. Rail fixtures use absolute clocks;
// preserve the existing relative walking-only experiment.
const tick=x=>Number.isSafeInteger(x)&&x>=0;
const exact=(x,keys)=>x&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
export function validateResearchLoop({board,starts,clock,policyByRole,mainMission,mainNoticeOffsets,regionConfig,researchLoop:r}){
 const stations=board.input.stations;
 const {catalogueMode='fixed',maxCatalogueNodes=50000,allowThreeTeams=false,runnerMode='baseline',hunterPublicMode='off',eventMode=false,optimizeVisits=false,longVisitMode=false,aggregatePredictionContext=false,maxPredictionStates=null,maxMetricNodes=10000,maxStations=4,maxMetricQueries=10000,maxTotalNodes=10000,maxTotalSets=10000,multiSlotOffsets=null,linkedSubMode=false,linkedSub59Mode=false,mainEvidenceAuditMode=false,predictionAuditMode=false,...required}=r??{};
 if(!['fixed','expanded'].includes(catalogueMode)||!tick(maxCatalogueNodes)||maxCatalogueNodes<1||maxCatalogueNodes>640000||catalogueMode==='expanded'&&(!eventMode||!longVisitMode||!optimizeVisits||r.missionMode==='fixed'))throw new TypeError('research catalogue settings');
 if(typeof aggregatePredictionContext!=='boolean'||maxPredictionStates!==null&&(!tick(maxPredictionStates)||maxPredictionStates<1||maxPredictionStates>100000)||!eventMode&&(aggregatePredictionContext||maxPredictionStates!==null)||typeof longVisitMode!=='boolean'||longVisitMode&&!eventMode||!tick(maxMetricNodes)||!maxMetricNodes||maxMetricNodes>640000||typeof optimizeVisits!=='boolean'||!['off','synthetic-regions-v1','synthetic-event-regions-v1'].includes(hunterPublicMode)||(['avoidance','public-greedy','public-control'].includes(runnerMode))!==(hunterPublicMode!=='off')||['public-greedy','public-control'].includes(runnerMode)&&hunterPublicMode!=='synthetic-event-regions-v1'||hunterPublicMode==='synthetic-regions-v1'&&(eventMode||allowThreeTeams)||hunterPublicMode==='synthetic-event-regions-v1'&&!eventMode||typeof eventMode!=='boolean'||![4,16,32,59].includes(maxStations)||![maxMetricQueries,maxTotalNodes,maxTotalSets].every(n=>tick(n)&&n>0&&n<=640000)||(!eventMode&&maxStations!==4)||!['baseline','lookahead','avoidance','public-greedy','public-control'].includes(runnerMode)||typeof allowThreeTeams!=='boolean'||!exact(required,['missionMode','hunterMode','issueOffset','deadlineOffset','noticeOffset','fixedStation','initialStations','templates','weights','targetDifficulty','maxStates','maxSets'])||
 !['fixed','M1','M2a','M2b','M2c'].includes(r.missionMode)||!['baseline','belief'].includes(r.hunterMode)||
 stations.length<4||stations.length>maxStations||board.competitionStations.length!==stations.length||
 (eventMode?clock.T>1800||!board.input.trips.length:clock.T>30||clock.waitSeconds!==1)||policyByRole.runner!=='P04'||policyByRole.hunter!=='P02'||mainMission!==null||mainNoticeOffsets!==null||
 !regionConfig||!Array.isArray(regionConfig.publicationOffsets)||!regionConfig.publicationOffsets.includes(r.issueOffset)||
 ![r.issueOffset,r.deadlineOffset,r.noticeOffset,r.targetDifficulty,r.maxStates,r.maxSets].every(tick)||
 r.issueOffset<1||r.deadlineOffset-r.issueOffset<2||r.deadlineOffset-r.issueOffset>(longVisitMode?600:30)||r.deadlineOffset>r.noticeOffset||r.noticeOffset>=clock.T||
 r.targetDifficulty>1000||!r.maxStates||!r.maxSets||r.maxStates>10000||r.maxSets>10000||
 !stations.includes(r.fixedStation)||!Array.isArray(r.initialStations)||!r.initialStations.includes(starts.runner)||
 new Set(r.initialStations).size!==r.initialStations.length||r.initialStations.some(s=>!stations.includes(s))||
 !Array.isArray(r.templates)||r.templates.length>10||new Set(r.templates.map(t=>t?.id)).size!==r.templates.length||
 r.templates.some(t=>!exact(t,['id','kind','stationIds'])||typeof t.id!=='string'||!t.id||t.kind!=='visit-any'||!Array.isArray(t.stationIds)||![1,2].includes(t.stationIds.length)||new Set(t.stationIds).size!==t.stationIds.length||t.stationIds.some(s=>!stations.includes(s)))||
 !Array.isArray(r.weights)||r.weights.length!==3||r.weights.some(w=>!tick(w)||w>1000))throw new TypeError('research loop settings');
 if(multiSlotOffsets!==null){
   const width=r.deadlineOffset-r.issueOffset,noticeDelay=r.noticeOffset-r.issueOffset;
   if(!Array.isArray(multiSlotOffsets)||multiSlotOffsets.length!==2||
      multiSlotOffsets[0]!==r.issueOffset||!multiSlotOffsets.every(tick)||
      multiSlotOffsets[1]-multiSlotOffsets[0]<width||
      multiSlotOffsets[1]+noticeDelay>=clock.T||
      !multiSlotOffsets.every(t=>regionConfig.publicationOffsets.includes(t))||
      catalogueMode!=='fixed'||!['fixed','M2a'].includes(r.missionMode)||
      !['baseline','lookahead'].includes(runnerMode))throw new TypeError('research multi-slot settings');
 }
 if(typeof linkedSubMode!=='boolean'||typeof linkedSub59Mode!=='boolean'||
    linkedSub59Mode&&(!linkedSubMode||maxStations!==59||stations.length!==59||!eventMode||
      !longVisitMode||clock.T!==1800||clock.waitSeconds!==60||r.missionMode!=='M2a')||
    linkedSubMode&&(multiSlotOffsets===null||(!linkedSub59Mode&&(maxStations!==4||clock.T>30||clock.waitSeconds!==1))))
   throw new TypeError('linked sub research settings');
 if(typeof mainEvidenceAuditMode!=='boolean'||mainEvidenceAuditMode&&multiSlotOffsets===null)throw new TypeError('main evidence audit settings');
 if(typeof predictionAuditMode!=='boolean'||predictionAuditMode&&!eventMode)throw new TypeError('prediction audit settings');
 const relativeBoard=structuredClone(board);
 const absolute=relativeBoard.input.trips.length>0;
 if(!absolute)relativeBoard.input.horizon=clock.T;
 return {config:structuredClone(r),board:relativeBoard,regions:structuredClone(regionConfig.regions),cap:clock.T,absolute,catalogueMode,maxCatalogueNodes,allowThreeTeams,runnerMode,hunterPublicMode,eventMode,optimizeVisits,longVisitMode,aggregatePredictionContext,maxPredictionStates,maxMetricNodes,maxStations,maxMetricQueries,maxTotalNodes,maxTotalSets,waitSeconds:clock.waitSeconds,...(multiSlotOffsets===null?{}:{multiSlotOffsets:[...multiSlotOffsets]}),...(linkedSubMode?{linkedSubMode:true}:{}),...(linkedSub59Mode?{linkedSub59Mode:true}:{}),...(mainEvidenceAuditMode?{mainEvidenceAuditMode:true}:{}),...(predictionAuditMode?{predictionAuditMode:true}:{})};
}
const generationSeed=(seed,inning)=>{
 // A separate generation draw; do not use either team's movement stream.
 let n=(seed^0x6d2b79f5)>>>0;
 for(const ch of inning)n=(Math.imul(n^ch.charCodeAt(0),16777619))>>>0;
 return n;
};
function historyFrames({inning,start,frames}){
 return frames.map(f=>({inningId:inning,frame:{...f,slot:f.slot-start,observedAt:f.observedAt===null?null:f.observedAt-start}}));
}
export function researchProposal({research,inning,runner,start,at,frames,seed,continuityConfirmed=true,slotIndex=0,slotSeed=null}){
 const c=research.config,u=slotSeed===null?generationSeed(seed,inning):slotSeed;
 if(!tick(slotIndex)||!tick(u)||u>0xffffffff)throw new TypeError('research generation stream');
 const nextSeed=(Math.imul(u,1664525)+1013904223)>>>0;
 if(!continuityConfirmed)return {proposal:null,internalStatus:'continuity-unconfirmed',nextSeed,at:at-start};
 if(c.missionMode==='fixed')return {proposal:{templateId:'fixed',kind:'visit-any',stationIds:[c.fixedStation],deadline:c.deadlineOffset},internalStatus:'fixed',nextSeed,at:at-start};
 const offset=research.absolute?start:0;
 const authorizedFrames=research.absolute?frames.map(frame=>({inningId:inning,frame})):historyFrames({inning,start,frames});
 let templates=c.templates,catalogue=null;
 if(research.catalogueMode==='expanded'){
   const history=convertRegionHistory({inningId:inning,runner,at:at-start+offset,start:offset,absolute:true,stations:research.board.input.stations,regions:research.regions,frames:authorizedFrames,maxStations:research.maxStations});
   catalogue=buildLateCatalogue({board:research.board,at:at-start+offset,start:offset,cap:research.cap+offset,deadline:c.deadlineOffset+offset,initialStations:c.initialStations,history,waitSeconds:research.waitSeconds,maxStations:research.maxStations,maxStates:c.maxStates,maxMetricNodes:research.maxCatalogueNodes});
   if(catalogue.kind!=='complete')return {proposal:null,internalStatus:catalogue.kind,nextSeed,at:at-start,diagnostics:{stage:'catalogue',catalogue}};
   templates=catalogue.templates;
 }
 const result=proposeVerifiedVisit({board:research.board,start:offset,at:at-start+offset,deadline:c.deadlineOffset+offset,cap:research.cap+offset,slot:slotIndex,seed:u,
   method:c.missionMode,weights:c.weights,targetDifficulty:c.targetDifficulty,initialStations:c.initialStations,
   inningId:inning,runner,regions:research.regions,frames:authorizedFrames,pois:[],templates,
   maxStates:c.maxStates,maxSets:c.maxSets,strictInterior:true,waitSeconds:research.waitSeconds,maxStations:research.maxStations,
   ...(research.eventMode?{eventMode:true,optimize:research.optimizeVisits,longVisitMode:research.longVisitMode,maxMetricNodes:research.maxMetricNodes,maxMetricQueries:research.maxMetricQueries,maxTotalNodes:research.maxTotalNodes,maxTotalSets:research.maxTotalSets,includeDiagnostics:true}:{})});
 const proposal=result.publicOutput.proposal;
 return {proposal:proposal?{...proposal,deadline:proposal.deadline-offset}:null,internalStatus:result.internalStatus,nextSeed:result.nextSeed,at:at-start,...(research.eventMode?{diagnostics:catalogue?{...result.diagnostics,catalogue}:result.diagnostics}:{})};
}
export function createResearchInning(research,start,hunterIds=[]){
 if(!research?.eventMode)return research;
 const {board,cap,waitSeconds,maxStations,config}=research;
 const create=initialStations=>createEventBelief({board,start,cap:start+cap,initialStations,waitSeconds,maxStations,maxStates:research.maxPredictionStates??config.maxStates,aggregateContext:research.aggregatePredictionContext});
 return {...research,eventEstimator:config.hunterMode==='belief'?create(config.initialStations):null,eventActions:createBoardActions(board),
   hunterEstimators:new Map(research.hunterPublicMode==='synthetic-event-regions-v1'&&research.runnerMode==='avoidance'?hunterIds.map(id=>[id,create(board.input.stations)]):[])};
}
export function researchHunterChoice({research,beliefAudit,inning,runner,start,at,frames,teamId,ownStation,context,seed,baseline,legalIds}){
 const c=research.config;
 const history=convertRegionHistory({inningId:inning,runner,at,start,absolute:research.absolute,stations:research.board.input.stations,regions:research.regions,
   frames:frames.map(frame=>({inningId:inning,frame})),maxStations:research.maxStations});
 const offset=research.absolute?start:0;
 if(research.eventMode){
   // The private trace observes the actual call, including skipped forecasts.
   const estimator=beliefAudit?{forecast(request){
     beliefAudit.forecasts.push(structuredClone(request));
     return research.eventEstimator.forecast(request);
   }}:research.eventEstimator;
   return chooseEventBeliefAction({estimator,actions:research.eventActions,at,start,cap:start+research.cap,
     waitSeconds:research.waitSeconds,ownStation,context,history,baseline,legalIds,
     recordInput:beliefAudit?input=>beliefAudit.choices.push(structuredClone(input)):undefined,
     includePredictionAudit:research.predictionAuditMode===true});
 }
 const chosen=chooseBeliefAction({board:research.board,start:offset,at:at-start+offset,cap:research.cap+offset,ownStation,
   context:{...context,arrivedAt:context.arrivedAt-start+offset},teamId,initialStations:c.initialStations,history,seed,maxStates:c.maxStates});
 if(!legalIds.includes(chosen.actionId)||chosen.rng!==baseline.rng)throw new Error('research legal action or RNG mismatch');
 return chosen.reason==='belief-station-presence'?chosen:{...baseline,reason:chosen.reason};
}

export function researchRunnerChoice({research,start,at,ownStation,context,objective,baseline,legalIds}){
 const offset=research.absolute?start:0;
 return chooseRunnerVisit({board:research.board,start:offset,at:at-start+offset,cap:research.cap+offset,deadline:objective.sampleAt-start+offset,
   ownStation,context:{...context,arrivedAt:context.arrivedAt-start+offset},targets:objective.stationIds??[objective.stationId],
   baseline,legalIds,waitSeconds:research.waitSeconds,maxNodes:research.config.maxStates,includeAllowedIds:['avoidance','public-greedy','public-control'].includes(research.runnerMode)});
}

export function researchAvoidanceChoice({research,inning,runner,hunterIds,start,at,ownStation,context,notices,baseline,legalIds,missionActive,recordHistory}){
 const hunters=hunterPublicHistory({inning,runner,hunterIds,start,at,absolute:research.absolute,stations:research.board.input.stations,regions:research.regions,notices,maxStations:research.maxStations??4});
 recordHistory?.(structuredClone(hunters));
 const {allowedIds:compatible,...clean}=baseline;
 const allowedIds=missionActive?(compatible??[clean.actionId]):legalIds;
 const offset=research.absolute?start:0;
 if(!hunters.some(h=>h.history.some(o=>o.stations!==null)))return {...clean,reason:'no-verified-hunter-publication',allowedIds};
 if(research.runnerMode==='public-control')return {...clean,reason:'publication-only-control',allowedIds};
 if(research.runnerMode==='public-greedy'){
   const rows=research.eventActions.candidates({position:{mode:'station',stationId:ownStation,readyAt:at},context,at,start,cap:start+research.cap,waitSeconds:research.waitSeconds}).filter(r=>allowedIds.includes(r.hint.actionId));
   const recent=hunters.map(h=>h.history.at(-1)?.stations??[]);
   const risks=rows.map(r=>({id:r.hint.actionId,risk:recent.filter(xs=>xs.includes(r.stationId)).length}));
   const low=Math.min(...risks.map(r=>r.risk)),ties=risks.filter(r=>r.risk===low).map(r=>r.id).sort();
   return {...clean,actionId:ties.includes(clean.actionId)?clean.actionId:ties[0],reason:'public-region-greedy',allowedIds};
 }
 const chosen=research.eventMode?chooseEventAvoidance({estimators:research.hunterEstimators,hunters,actions:research.eventActions,at,start,cap:start+research.cap,waitSeconds:research.waitSeconds,ownStation,context,baseline:clean,allowedIds}):choosePublicAvoidance({board:research.board,start:offset,at:at-start+offset,cap:research.cap+offset,ownStation,
   context:{...context,arrivedAt:context.arrivedAt-start+offset},hunters,baseline:clean,allowedIds,waitSeconds:research.waitSeconds,maxStates:research.config.maxStates});
 if(!allowedIds.includes(chosen.actionId)||chosen.rng!==clean.rng)throw new Error('avoidance legal or RNG mismatch');
 return {...chosen,allowedIds};
}
