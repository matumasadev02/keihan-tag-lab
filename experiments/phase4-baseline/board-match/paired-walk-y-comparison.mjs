import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import config from '../../base-mobility-candidates.json' with {type:'json'};
import {loadBoardInput} from '../../../engine/phase4-baseline/board-input.mjs';
import {competitionStations,starts,facilities,syntheticRegionConfig,scheduleOptions,clock} from './run.mjs';
import {createBoardMatch} from '../../../engine/phase4-baseline/board-match.mjs';
import {addWalkYCandidate} from './walk-y-input.mjs';
import {defaultBoardScenarios} from './run-batch.mjs';

const args=process.argv.slice(2);
if(args.some(x=>x!=='--near-y')||args.filter(x=>x==='--near-y').length>1)throw new TypeError('usage: node paired-walk-y-comparison.mjs [--near-y]');
const includeNearY=args.includes('--near-y');

const candidate=config.walkCandidates.find(x=>x.id==='Y');
if(!candidate||candidate.fromStationId!=='kh_yodoyabashi'||candidate.toStationId!=='kh_kitahama'||candidate.walkMinutes!==10)throw Error('Y candidate missing or changed');
const repository=fileURLToPath(new URL('../../..',import.meta.url));
const executingSha=execFileSync('git',['rev-parse','HEAD'],{cwd:repository,encoding:'utf8'}).trim();
if(execFileSync('git',['status','--porcelain'],{cwd:repository,encoding:'utf8'}).trim())throw Error('comparison requires clean worktree');
const baseBoard=loadBoardInput({scheduleOptions,competitionStations});
const {board:plusBoard,walks:yWalks}=addWalkYCandidate(baseBoard,candidate);
const runStarts=includeNearY?{runner:'kh_yodoyabashi',hunters:['kh_temmabashi','hk_osaka_umeda']}:starts;
const runFacilities=includeNearY?['kh_yodoyabashi','kh_temmabashi','hk_osaka_umeda','kh_kitahama']:facilities;
const nearSeeds=[0,42,1024,65535,20261210],nearEncounters=['verified','denied','verified','unknown','verified'];
const scenarios=includeNearY?[2,3].flatMap(teamCount=>nearSeeds.map((seed,i)=>({teamCount,seed,encounter:nearEncounters[i]}))):defaultBoardScenarios(5);
const stripWalks=x=>{const c=structuredClone(x);delete c.walks;return c;};
if(JSON.stringify(stripWalks(baseBoard.input))!==JSON.stringify(stripWalks(plusBoard.input)))throw Error('input differs outside walks');
const generatedWalks=plusBoard.input.walks.filter(w=>yWalks.some(y=>y.linkId===w.linkId));
if(JSON.stringify(generatedWalks)!==JSON.stringify(yWalks))throw Error('directed Y walk diff mismatch');
const configs={baseline:createBoardMatch({board:baseBoard,clock,starts:runStarts,facilities:runFacilities,K:8,Q:16,policyByRole:{runner:'P01',hunter:'P03'},regionConfig:syntheticRegionConfig}),
  treatment:createBoardMatch({board:plusBoard,clock,starts:runStarts,facilities:runFacilities,K:8,Q:16,policyByRole:{runner:'P01',hunter:'P03'},regionConfig:syntheticRegionConfig})};
const status=x=>x.error?'failure':x.run?.result?.timeline?.some(e=>e.kind==='settlement'&&e.status==='exception')?'exception':
  x.run?.result?.kind==='normal'?'completed':x.run?.result?.kind==='review-required'||x.run?.result?.kind==='blocked'?'pending':'failure';
const rows=[];
for(const scenario of scenarios){
 const sides={};
 for(const side of ['baseline','treatment'])try{sides[side]={run:configs[side](scenario)};sides[side].status=status(sides[side]);}catch(error){sides[side]={status:'failure',error:{name:error.name,message:error.message}};}
 rows.push({...scenario,sides});
}
const count=side=>Object.fromEntries(['completed','pending','exception','failure'].map(k=>[k,rows.filter(r=>r.sides[side].status===k).length]));
const comparable=rows.filter(r=>!['failure'].includes(r.sides.baseline.status)&&!['failure'].includes(r.sides.treatment.status));
const countYCompletions=run=>run.result.boardInnings.reduce((total,inning)=>{
 const ev=inning.events;let n=0;
 for(const action of ev.filter(e=>e.kind==='action'&&e.position?.mode==='walking'&&yWalks.some(w=>w.linkId===e.position.linkId)))
  if(ev.some(e=>e.team===action.team&&e.kind==='complete'&&e.mode==='walking'&&e.position?.stationId===action.position.toStationId&&e.at===action.position.arrivalAt))n++;
 return total+n;
},0);
const paired= comparable.map(r=>({teamCount:r.teamCount,seed:r.seed,encounter:r.encounter,baseline:r.sides.baseline.run.result.kind,treatment:r.sides.treatment.run.result.kind,
 baselineWinner:r.sides.baseline.run.result.winner,treatmentWinner:r.sides.treatment.run.result.winner,
 baselineCaptureInnings:r.sides.baseline.run.result.innings.filter(i=>i.reason==='capture').length,treatmentCaptureInnings:r.sides.treatment.run.result.innings.filter(i=>i.reason==='capture').length,
 baselineTimeoutInnings:r.sides.baseline.run.result.innings.filter(i=>i.reason==='cap').length,treatmentTimeoutInnings:r.sides.treatment.run.result.innings.filter(i=>i.reason==='cap').length,
 baselineYCompletions:countYCompletions(r.sides.baseline.run),treatmentYCompletions:countYCompletions(r.sides.treatment.run),
 baselineRankGroups:r.sides.baseline.run.result.rankGroups??null,treatmentRankGroups:r.sides.treatment.run.result.rankGroups??null}));
let nearY=null;
if(includeNearY){
 const summarizeNearSide=side=>{const own=rows.map(p=>p.sides[side]);const results=own.filter(x=>x.run).map(x=>x.run.result);const events=results.flatMap(x=>x.boardInnings??[]).flatMap(i=>i.events);
  const yActions=events.filter(e=>e.kind==='action'&&e.position?.mode==='walking'&&e.position.linkId&&yWalks.some(w=>w.linkId===e.position.linkId));
  const yDone=results.reduce((n,r)=>n+countYCompletions({result:r}),0);
  return {statusCounts:Object.fromEntries(['completed','pending','exception','failure'].map(k=>[k,own.filter(x=>x.status===k).length])),yStarts:yActions.length,yCompletions:yDone,
   captureInnings:results.reduce((n,r)=>n+(r.innings??[]).filter(i=>i.reason==='capture').length,0),capInnings:results.reduce((n,r)=>n+(r.innings??[]).filter(i=>i.reason==='cap').length,0)};};
 nearY={scenarioSource:'事前固定の近接配置行列',teams:[2,3],seeds:nearSeeds,encountersBySeed:nearEncounters,pairCount:rows.length,starts:runStarts,facilities:runFacilities,
   safetyCutoff:null,readiness:'全チーム準備済み',axis:'B59既存徒歩 vs B59既存徒歩+Yのみ',sameOtherInputs:true,
   sideMetrics:{baseline:summarizeNearSide('baseline'),treatment:summarizeNearSide('treatment')}};
}
const traversalStats=side=>{const events=rows.flatMap(r=>r.sides[side].run?.result?.boardInnings??[]).flatMap(i=>i.events);const starts=events.filter(e=>e.kind==='action'&&e.position?.mode==='walking');return {walkingStarts:starts.length,walkingCompletions:events.filter(e=>e.kind==='complete'&&e.mode==='walking').length,yStarts:starts.filter(e=>e.position.linkId&&yWalks.some(w=>w.linkId===e.position.linkId)).length};};
const settledInnings=side=>rows.flatMap(r=>r.sides[side].run?.result?.timeline??[]).filter(e=>e.kind==='settlement'&&e.status==='settled').length;
const identicalInternalResults=comparable.filter(r=>JSON.stringify(r.sides.baseline.run.result)===JSON.stringify(r.sides.treatment.run.result)).length;
// Explicit coverage probe (separate from the fixed main seed matrix): identical layout and controls;
// only the candidate link is enabled on treatment. Seed 1024 selects and completes Y in inning one.
const probeStarts={runner:'kh_yodoyabashi',hunters:starts.hunters},probeFacilities=[];
const probeScenario={teamCount:2,seed:1024,encounter:'denied',safetyAt:601};
const probeBase=createBoardMatch({board:baseBoard,clock,starts:probeStarts,facilities:probeFacilities,K:8,Q:16,policyByRole:{runner:'P01',hunter:'P01'}})(probeScenario);
const probeY=createBoardMatch({board:plusBoard,clock,starts:probeStarts,facilities:probeFacilities,K:8,Q:16,policyByRole:{runner:'P01',hunter:'P01'}})(probeScenario);
const events=probeY.result.boardInnings[0].events;
const offered=events.some(e=>e.team==='A'&&e.at===300&&e.position?.mode==='walking'&&e.position.fromStationId===candidate.fromStationId&&e.position.toStationId===candidate.toStationId&&e.position.arrivalAt===900);
const completed=events.some(e=>e.team==='A'&&e.at===900&&e.kind==='complete'&&e.mode==='walking'&&e.position?.mode==='station'&&e.position.stationId===candidate.toStationId);
const probeDiff={baseKind:probeBase.result.kind,treatmentKind:probeY.result.kind,offered,completed,baseWalkEvents:probeBase.result.boardInnings[0].events.filter(e=>e.position?.mode==='walking').length,
 treatmentWalkEvents:events.filter(e=>e.position?.mode==='walking').length};
const controlHasY=probeBase.result.boardInnings[0].events.some(e=>e.position?.linkId&&yWalks.some(w=>w.linkId===e.position.linkId));
const sourceBytes=readFileSync(new URL('../../base-mobility-candidates.json',import.meta.url));
const afterSha=execFileSync('git',['rev-parse','HEAD'],{cwd:repository,encoding:'utf8'}).trim(),afterDirty=execFileSync('git',['status','--porcelain'],{cwd:repository,encoding:'utf8'}).trim();
const output={experiment:includeNearY?'phase4-b59-plus-y-walk-near-y-v1':'phase4-b59-plus-y-walk-v1',status:'unadopted descriptive comparison; no effect inference',provenance:{base:includeNearY?'814285cacd82742856a8d127b80ba0d894262d09':'5aa40e8523be5c14ef088a3f257fab89caed2b54',executingSha,dirty:'clean',candidateFile:'experiments/base-mobility-candidates.json',candidateSha256:createHash('sha256').update(sourceBytes).digest('hex'),candidate,walkDiff:yWalks},
 invariants:{physicalStations:59,competitionStations:59,railTripsAndCallsEqual:JSON.stringify(baseBoard.input.trips)===JSON.stringify(plusBoard.input.trips),boardingEqual:JSON.stringify(baseBoard.input.trips.map(t=>t.stops.map(s=>[s.stationId,s.canBoard,s.canAlight])))===JSON.stringify(plusBoard.input.trips.map(t=>t.stops.map(s=>[s.stationId,s.canBoard,s.canAlight]))),
 inputEqualOutsideWalks:true,clock:{deadline:6460,h0:300,T:1800,W:30,V:20,waitSeconds:60},scheduleOptions,starts:runStarts,facilities:runFacilities,K:8,Q:16,movementPoints:0,missions:null,regions:syntheticRegionConfig},
 design:{teams:[2,3],scenarioSource:includeNearY?'fixed near-Y matrix':'defaultBoardScenarios(5)',pairs:rows.length,axis:'B59 existing walks vs B59 plus only Y, bidirectional, 600 seconds',walkTraversals:{baseline:traversalStats('baseline'),treatment:traversalStats('treatment')},counts:{baseline:count('baseline'),treatment:count('treatment')},settledInnings:{baseline:settledInnings('baseline'),treatment:settledInnings('treatment')},comparablePairs:comparable.length,identicalInternalResults,pairedOutcomes:paired,...(nearY?{nearY}:{}),nearLinkCoverageProbe:{seed:1024,scenario:probeScenario,starts:probeStarts,facilities:probeFacilities,controlHasY,...probeDiff}},pairs:rows};
console.log(JSON.stringify(output));
if(rows.some(r=>r.sides.baseline.status==='failure'||r.sides.treatment.status==='failure')||!offered||!completed||controlHasY||!output.invariants.railTripsAndCallsEqual||afterSha!==executingSha||afterDirty)process.exitCode=1;
