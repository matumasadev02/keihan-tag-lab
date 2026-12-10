import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {loadGraph} from '../../../scripts/validate-graph.mjs';
import {loadBoardInput} from '../../../engine/phase4-baseline/board-input.mjs';
import {refineKnownStops} from '../../physical-stop-refinement/refine.mjs';
import {createBoardMatch} from '../../../engine/phase4-baseline/board-match.mjs';
import {competitionStations,starts,facilities,syntheticRegionConfig,scheduleOptions,clock} from './run.mjs';
import {defaultBoardScenarios} from './run-batch.mjs';
import hankyu from '../../../data/keihan-3way/hankyu-service-patterns.json' with {type:'json'};

const repo=fileURLToPath(new URL('../../..',import.meta.url));
const sha=execFileSync('git',['rev-parse','HEAD'],{cwd:repo,encoding:'utf8'}).trim();
if(execFileSync('git',['status','--porcelain'],{cwd:repo,encoding:'utf8'}).trim())throw Error('comparison requires clean worktree');
const base=loadBoardInput({scheduleOptions,competitionStations});
const provenance=base.input.trips.map(t=>({tripId:t.tripId,originalTripId:t.tripId}));
const refined=refineKnownStops({manifest:base.manifest},{input:base.input,provenance},hankyu,false);
const treatment={...base,input:refined.input};
const stripped=trip=>trip.stops.filter(s=>!refined.hiddenIds.includes(s.stationId));
const originalTripsPreserved=base.input.trips.every((t,i)=>JSON.stringify({...refined.input.trips[i],stops:stripped(refined.input.trips[i])})===JSON.stringify(t));
const addedStops=refined.input.trips.flatMap(t=>t.stops.filter(s=>refined.hiddenIds.includes(s.stationId)));
const inaccessible=addedStops.every(s=>!s.canBoard&&!s.canAlight);
const sameWalks=JSON.stringify(base.input.walks)===JSON.stringify(treatment.input.walks);
const sameBuffers=JSON.stringify(base.input.buffers)===JSON.stringify(treatment.input.buffers);
const competitionStationsUnchanged=base.input.stations.length===competitionStations.length&&competitionStations.every(s=>base.input.stations.includes(s))&&
 refined.input.stations.filter(s=>!refined.hiddenIds.includes(s)).length===base.input.stations.length&&base.input.stations.every(s=>refined.input.stations.includes(s));
const hiddenNotInRegionMap=Object.values(syntheticRegionConfig.regions).flat().every(s=>!refined.hiddenIds.includes(s));
const zeroDwell=addedStops.every(s=>s.arrival===s.departure);
if(!originalTripsPreserved||!inaccessible||!sameWalks||!sameBuffers||!competitionStationsUnchanged||!hiddenNotInRegionMap||!zeroDwell)throw Error('physical-stop scope invariant failed');
const configs={baseline:createBoardMatch({board:base,clock,starts,facilities,K:8,Q:16,policyByRole:{runner:'P01',hunter:'P03'},regionConfig:syntheticRegionConfig}),
 treatment:createBoardMatch({board:treatment,clock,starts,facilities,K:8,Q:16,policyByRole:{runner:'P01',hunter:'P03'},regionConfig:syntheticRegionConfig})};
const status=x=>x.error?'failure':x.run?.result?.timeline?.some(e=>e.kind==='settlement'&&e.status==='exception')?'exception':
 x.run?.result?.kind==='normal'?'completed':x.run?.result?.kind==='review-required'||x.run?.result?.kind==='blocked'?'pending':'failure';
const rows=[];
for(const scenario of defaultBoardScenarios(5)){
 const sides={};
 for(const side of ['baseline','treatment'])try{sides[side]={run:configs[side](scenario)};sides[side].status=status(sides[side]);}catch(error){sides[side]={status:'failure',error:{name:error.name,message:error.message}};}
 rows.push({...scenario,sides});
}
const outcomes=side=>rows.map(r=>{const result=r.sides[side].run?.result;return {kind:result?.kind,winner:result?.winner,rankGroups:result?.rankGroups??null,
 captureInnings:result?.innings?.filter(i=>i.reason==='capture').length??null,timeoutInnings:result?.innings?.filter(i=>i.reason==='cap').length??null,
 settled:result?.timeline?.filter(e=>e.kind==='settlement'&&e.status==='settled').length??null};});
const baseOutcome=outcomes('baseline'),refinedOutcome=outcomes('treatment');
const rawResultEqual=rows.filter(r=>r.sides.baseline.run&&r.sides.treatment.run&&JSON.stringify(r.sides.baseline.run.result)===JSON.stringify(r.sides.treatment.run.result)).length;
const outcomeChanges=rows.flatMap((r,i)=>JSON.stringify(baseOutcome[i])===JSON.stringify(refinedOutcome[i])?[]:[{teamCount:r.teamCount,seed:r.seed,encounter:r.encounter,baseline:baseOutcome[i],physicalStops:refinedOutcome[i]}]);
const detailedChanges=rows.flatMap(r=>{
 const a=r.sides.baseline.run?.result,b=r.sides.treatment.run?.result;if(!a||!b)return [];
 const projection=x=>({kind:x.kind,winner:x.winner,rankGroups:x.rankGroups??null,innings:x.innings?.map(i=>({reason:i.reason,score:i.score??null})),timeline:x.timeline?.filter(e=>e.kind==='settlement').map(e=>({status:e.status,team:e.team}))});
 return JSON.stringify(projection(a))===JSON.stringify(projection(b))?[]:[{teamCount:r.teamCount,seed:r.seed,baseline:projection(a),physicalStops:projection(b)}];
});
const traversals=side=>rows.flatMap(r=>r.sides[side].run?.result?.boardInnings??[]).flatMap(i=>i.events)
 .filter(e=>e.kind==='action'&&e.position?.mode==='on-train').length;
const hiddenSet=new Set(refined.hiddenIds);
const hiddenContinuations=side=>rows.flatMap(r=>r.sides[side].run?.result?.boardInnings??[]).flatMap(i=>i.events)
 .filter(e=>e.mode==='rail-continue'&&hiddenSet.has(e.position?.fromStationId)).length;
const exposed=side=>rows.flatMap(r=>r.sides[side].run?.result?.boardInnings??[]).flatMap(i=>i.events)
 .filter(e=>e.position?.mode==='on-train').length;
const counts=side=>Object.fromEntries(['completed','pending','exception','failure'].map(k=>[k,rows.filter(r=>r.sides[side].status===k).length]));
const addedCountByTrip=Object.fromEntries(refined.input.trips.filter(t=>stripped(t).length<t.stops.length).map(t=>[t.tripId,t.stops.length-stripped(t).length]));
const probeClock={...clock,h0:461,T:1200};
const probeStarts={runner:'hk_takatsukishi',hunters:starts.hunters};
const probeRegions={...syntheticRegionConfig,publicationOffsets:[113],observationDelaySeconds:0};
const probeScenario={teamCount:2,seed:0,encounter:'denied',safetyAt:521};
const probeRuns={baseline:createBoardMatch({board:base,clock:probeClock,starts:probeStarts,facilities:[],K:8,Q:16,policyByRole:{runner:'P01',hunter:'P03'},regionConfig:probeRegions})(probeScenario),
 physicalStops:createBoardMatch({board:treatment,clock:probeClock,starts:probeStarts,facilities:[],K:8,Q:16,policyByRole:{runner:'P01',hunter:'P03'},regionConfig:probeRegions})(probeScenario)};
const probeInning=x=>x.result.boardInnings[0];
const probeEvents=Object.fromEntries(Object.entries(probeRuns).map(([side,run])=>[side,probeInning(run).events]));
const probeNotice=side=>probeInning(probeRuns[side]).regionNotices??[];
const probeStopEvents=side=>probeEvents[side].filter(e=>e.mode==='rail-continue'&&e.at===574&&e.position?.mode==='on-train'&&hiddenSet.has(e.position?.fromStationId)).map(e=>({team:e.team,mode:e.position.mode,from:e.position.fromStationId,to:e.position.toStationId,arrivalAt:e.position.arrivalAt}));
const probeAlights=side=>probeEvents[side].filter(e=>e.at===981&&e.position?.mode==='station').map(e=>({team:e.team,kind:e.kind,mode:e.position.mode,stationId:e.position.stationId}));
const probeSummary={scenario:probeScenario,clock:probeClock,starts:probeStarts,facilities:[],policyByRole:{runner:'P01',hunter:'P03'},publicationOffsets:probeRegions.publicationOffsets,
 outcomes:Object.fromEntries(Object.entries(probeRuns).map(([side,run])=>[side,{kind:run.result.kind,winner:run.result.winner,rankGroups:run.result.rankGroups??null}])),
 addedStationPassage:probeStopEvents('physicalStops'),regionNotices:{baseline:probeNotice('baseline'),physicalStops:probeNotice('physicalStops')},
 alightBoundary:{baseline:probeAlights('baseline'),physicalStops:probeAlights('physicalStops')},rawEventsEqual:JSON.stringify(probeEvents.baseline)===JSON.stringify(probeEvents.physicalStops)};
const output={experiment:'phase4-b59-plus-closed-physical-stops-v1',status:'unadopted paired research; fixed cases only',provenance:{base:'c06b91e1af3dc302870be46427e592420ba10b74',executingSha:sha,clean:true,
 refinement:'refineKnownStops(...,false)',helper:'experiments/physical-stop-refinement/refine.mjs'},invariants:{competitionStations:59,allPhysicalStations:refined.input.stations.length,
 hiddenStationIds:refined.hiddenIds,insertedEvents:refined.insertedEvents,refinedTrips:refined.refinedTrips,originalStopCallsAndTimesUnchanged:originalTripsPreserved,
 addedStopsBoardable:false,addedStopsAlightable:false,walksUnchanged:sameWalks,buffersUnchanged:sameBuffers,competitionStationsUnchanged,addedStopsAbsentFromRegionMap:hiddenNotInRegionMap,starts,facilities,clock,scheduleOptions,K:8,Q:16,movementPoints:0,
 regions:syntheticRegionConfig,zeroDwellAtAddedStops:zeroDwell,addedEventsPerTrip:addedCountByTrip},design:{teams:[2,3],scenarioSource:'defaultBoardScenarios(5)',pairs:rows.length,
 axis:'B59 base vs identical input with only mapped inaccessible Hankyu intermediate physical stops',samePolicy:{runner:'P01',hunter:'P03'},counts:{baseline:counts('baseline'),physicalStops:counts('treatment')},
 pairedOutcomeChanges:outcomeChanges,competitiveOutcomeProjectionChanges:detailedChanges.length,detailedChanges,rawResultEqualPairs:rawResultEqual,
 onTrainPositionEvents:{baseline:exposed('baseline'),physicalStops:exposed('treatment')},onTrainActionEvents:{baseline:traversals('baseline'),physicalStops:traversals('treatment')},
 addedStopContinuations:{standard:{baseline:hiddenContinuations('baseline'),physicalStops:hiddenContinuations('treatment')},probe:{baseline:probeEvents.baseline.filter(e=>e.mode==='rail-continue'&&hiddenSet.has(e.position?.fromStationId)).length,physicalStops:probeEvents.physicalStops.filter(e=>e.mode==='rail-continue'&&hiddenSet.has(e.position?.fromStationId)).length}},nearStopProbe:probeSummary,
 caveat:'Train actionIds encode stop indexes. Inserted calls can change lexical action ordering and fixed-seed tie choices; equal outcomes do not establish general invariance. Raw traces and indexes can differ without a competitive outcome change.'},pairs:rows};
console.log(JSON.stringify(output));
if(rows.some(r=>r.sides.baseline.status==='failure'||r.sides.treatment.status==='failure')||!originalTripsPreserved||!inaccessible||!sameWalks||!sameBuffers||!competitionStationsUnchanged||!hiddenNotInRegionMap||!zeroDwell||
 probeSummary.addedStationPassage.length===0||!probeSummary.alightBoundary.baseline.some(e=>e.team==='A'&&e.stationId==='hk_minami_ibaraki')||
 !probeSummary.alightBoundary.physicalStops.some(e=>e.team==='A'&&e.stationId==='hk_minami_ibaraki')||
 !['baseline','physicalStops'].every(side=>probeSummary.regionNotices[side].some(n=>n.slot===574&&n.region===null&&n.observedAt===null))||
 execFileSync('git',['rev-parse','HEAD'],{cwd:repo,encoding:'utf8'}).trim()!==sha||execFileSync('git',['status','--porcelain'],{cwd:repo,encoding:'utf8'}).trim())process.exitCode=1;
