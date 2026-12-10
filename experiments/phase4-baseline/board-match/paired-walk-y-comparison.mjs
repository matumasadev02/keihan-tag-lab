import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import config from '../../base-mobility-candidates.json' with {type:'json'};
import {loadGraph} from '../../../scripts/validate-graph.mjs';
import {loadBoardInput} from '../../../engine/phase4-baseline/board-input.mjs';
import {createDefaultBoardMatch,competitionStations,starts,facilities,syntheticRegionConfig,scheduleOptions} from './run.mjs';
import {defaultBoardScenarios} from './run-batch.mjs';

const candidate=config.walkCandidates.find(x=>x.id==='Y');
if(!candidate||candidate.fromStationId!=='kh_yodoyabashi'||candidate.toStationId!=='kh_kitahama'||candidate.walkMinutes!==10)throw Error('Y candidate missing or changed');
const yWalks=[
  {linkId:JSON.stringify(['walk',candidate.fromStationId,candidate.toStationId]),fromStationId:candidate.fromStationId,toStationId:candidate.toStationId,duration:candidate.walkMinutes*60},
  {linkId:JSON.stringify(['walk',candidate.toStationId,candidate.fromStationId]),fromStationId:candidate.toStationId,toStationId:candidate.fromStationId,duration:candidate.walkMinutes*60}
].sort((a,b)=>a.fromStationId.localeCompare(b.fromStationId)||a.toStationId.localeCompare(b.toStationId));
const repository=fileURLToPath(new URL('../../..',import.meta.url));
const executingSha=execFileSync('git',['rev-parse','HEAD'],{cwd:repository,encoding:'utf8'}).trim();
if(execFileSync('git',['status','--porcelain'],{cwd:repository,encoding:'utf8'}).trim())throw Error('comparison requires clean worktree');
const baseBoard=loadBoardInput({scheduleOptions,competitionStations});
const plusBoard=structuredClone(baseBoard);plusBoard.input.walks.push(...yWalks);plusBoard.input.walks.sort((a,b)=>a.fromStationId.localeCompare(b.fromStationId)||a.toStationId.localeCompare(b.toStationId)||a.linkId.localeCompare(b.linkId));
const stripWalks=x=>{const c=structuredClone(x);delete c.walks;return c;};
if(JSON.stringify(stripWalks(baseBoard.input))!==JSON.stringify(stripWalks(plusBoard.input)))throw Error('input differs outside walks');
const generatedWalks=plusBoard.input.walks.filter(w=>yWalks.some(y=>y.linkId===w.linkId));
if(JSON.stringify(generatedWalks)!==JSON.stringify(yWalks))throw Error('directed Y walk diff mismatch');
const configs={baseline:createDefaultBoardMatch({policyByRole:{runner:'P01',hunter:'P03'},regionConfig:syntheticRegionConfig}),
  treatment:createDefaultBoardMatch({policyByRole:{runner:'P01',hunter:'P03'},regionConfig:syntheticRegionConfig,extraWalks:yWalks})};
const status=x=>x.error?'failure':x.run?.result?.timeline?.some(e=>e.kind==='settlement'&&e.status==='exception')?'exception':
  x.run?.result?.kind==='normal'?'completed':x.run?.result?.kind==='review-required'||x.run?.result?.kind==='blocked'?'pending':'failure';
const rows=[];
for(const scenario of defaultBoardScenarios(5)){
 const sides={};
 for(const side of ['baseline','treatment'])try{sides[side]={run:configs[side](scenario)};sides[side].status=status(sides[side]);}catch(error){sides[side]={status:'failure',error:{name:error.name,message:error.message}};}
 rows.push({...scenario,sides});
}
const count=side=>Object.fromEntries(['completed','pending','exception','failure'].map(k=>[k,rows.filter(r=>r.sides[side].status===k).length]));
const comparable=rows.filter(r=>!['failure'].includes(r.sides.baseline.status)&&!['failure'].includes(r.sides.treatment.status));
const paired= comparable.map(r=>({teamCount:r.teamCount,seed:r.seed,encounter:r.encounter,baseline:r.sides.baseline.run.result.kind,treatment:r.sides.treatment.run.result.kind,
 baselineWinner:r.sides.baseline.run.result.winner,treatmentWinner:r.sides.treatment.run.result.winner,
 baselineCaptures:r.sides.baseline.run.result.innings.reduce((n,i)=>n+i.captureTeams.length,0),treatmentCaptures:r.sides.treatment.run.result.innings.reduce((n,i)=>n+i.captureTeams.length,0)}));
const traversalCounts=side=>rows.flatMap(r=>r.sides[side].run?.result?.boardInnings??[]).flatMap(i=>i.events).filter(e=>e.position?.mode==='walking').length;
// Explicit coverage probe (separate from the fixed main seed matrix): identical layout and controls;
// only the candidate link is enabled on treatment. Seed 1024 selects and completes Y in inning one.
const probeStarts={runner:'kh_yodoyabashi',hunters:starts.hunters},probeFacilities=[];
const probeScenario={teamCount:2,seed:1024,encounter:'denied'};
const probeBase=createDefaultBoardMatch({policyByRole:{runner:'P01',hunter:'P01'},starts:probeStarts,facilities:probeFacilities})(probeScenario);
const probeY=createDefaultBoardMatch({policyByRole:{runner:'P01',hunter:'P01'},starts:probeStarts,facilities:probeFacilities,extraWalks:yWalks})(probeScenario);
const events=probeY.result.boardInnings[0].events;
const offered=events.some(e=>e.team==='A'&&e.at===300&&e.position?.mode==='walking'&&e.position.fromStationId===candidate.fromStationId&&e.position.toStationId===candidate.toStationId&&e.position.arrivalAt===900);
const completed=events.some(e=>e.team==='A'&&e.at===900&&e.kind==='complete'&&e.mode==='walking'&&e.position?.mode==='station'&&e.position.stationId===candidate.toStationId);
const probeDiff={baseKind:probeBase.result.kind,treatmentKind:probeY.result.kind,offered,completed,baseWalkEvents:probeBase.result.boardInnings[0].events.filter(e=>e.position?.mode==='walking').length,
 treatmentWalkEvents:events.filter(e=>e.position?.mode==='walking').length};
const sourceBytes=readFileSync(new URL('../../base-mobility-candidates.json',import.meta.url));
const output={experiment:'phase4-b59-plus-y-walk-v1',status:'unadopted descriptive comparison; no effect inference',provenance:{base:'5aa40e8523be5c14ef088a3f257fab89caed2b54',executingSha,dirty:'clean',candidateFile:'experiments/base-mobility-candidates.json',candidateSha256:createHash('sha256').update(sourceBytes).digest('hex'),candidate,walkDiff:yWalks},
 invariants:{physicalStations:59,competitionStations:59,railTripsAndCallsEqual:JSON.stringify(baseBoard.input.trips)===JSON.stringify(plusBoard.input.trips),boardingEqual:JSON.stringify(baseBoard.input.trips.map(t=>t.stops.map(s=>[s.stationId,s.canBoard,s.canAlight])))===JSON.stringify(plusBoard.input.trips.map(t=>t.stops.map(s=>[s.stationId,s.canBoard,s.canAlight]))),
 inputEqualOutsideWalks:true,clock:{deadline:6460,h0:300,T:1800,W:30,V:20,waitSeconds:60},scheduleOptions,starts,facilities,K:8,Q:16,movementPoints:0,missions:null,regions:syntheticRegionConfig},
 design:{teams:[2,3],scenarioSource:'defaultBoardScenarios(5)',pairs:rows.length,axis:'B59 existing walks vs B59 plus only Y, bidirectional, 600 seconds',walkTraversals:{baseline:traversalCounts('baseline'),treatment:traversalCounts('treatment')},counts:{baseline:count('baseline'),treatment:count('treatment')},comparablePairs:comparable.length,pairedOutcomes:paired,nearLinkCoverageProbe:{seed:1024,scenario:probeScenario,starts:probeStarts,facilities:probeFacilities,...probeDiff}},pairs:rows};
console.log(JSON.stringify(output));
if(rows.some(r=>r.sides.baseline.status==='failure'||r.sides.treatment.status==='failure')||!offered||!completed||probeBase.result.kind!==probeY.result.kind||!output.invariants.railTripsAndCallsEqual)process.exitCode=1;
