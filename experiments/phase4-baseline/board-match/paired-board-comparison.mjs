import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import groups from '../../board-station-access/groups-rhk.json' with {type:'json'};
import {createDefaultBoardMatch,competitionStations,starts,facilities,syntheticRegionConfig,scheduleOptions,clock} from './run.mjs';
import {defaultBoardScenarios} from './run-batch.mjs';

// Descriptive plumbing pilot: G9 removes nine competition OD endpoints while
// retaining all 59 physical stops, scheduled calls, boarding, and walking.
const g9=groups.groups.find(g=>g.name==='G9');
if(!g9)throw new Error('G9 candidate missing');
const g9Restricted=new Set(g9.stations);
const eligibleStations=competitionStations.filter(s=>!g9Restricted.has(s));
const repository=fileURLToPath(new URL('../../..',import.meta.url));
const executingSha=execFileSync('git',['rev-parse','HEAD'],{cwd:repository,encoding:'utf8'}).trim();
const dirtyStatus=execFileSync('git',['status','--porcelain'],{cwd:repository,encoding:'utf8'}).trim();
if(dirtyStatus)throw new Error('paired comparison requires a clean worktree');
const configs={baseline:createDefaultBoardMatch({policyByRole:{runner:'P01',hunter:'P03'},regionConfig:syntheticRegionConfig}),
  treatment:createDefaultBoardMatch({policyByRole:{runner:'P01',hunter:'P03'},regionConfig:syntheticRegionConfig,eligibleStations})};
const status=x=>x.error?'failure':x.run?.result?.timeline?.some(e=>e.kind==='settlement'&&e.status==='exception')?'exception':
  x.run?.result?.kind==='normal'?'completed':x.run?.result?.kind==='review-required'||x.run?.result?.kind==='blocked'?'pending':'failure';
const rows=[];
for(const scenario of defaultBoardScenarios(5)){
  const pair=scenario;
  const sides={};
  for(const side of ['baseline','treatment']){
    try{sides[side]={status:'',run:configs[side](pair)};sides[side].status=status(sides[side]);}
    catch(error){sides[side]={status:'failure',error:{name:error.name,message:error.message}};}
  }
  rows.push({...pair,sides});
}
const counts=Object.fromEntries(['completed','pending','exception','failure'].map(k=>[k,rows.reduce((n,r)=>n+Number(r.sides.baseline.status===k),0)]));
const treatmentCounts=Object.fromEntries(['completed','pending','exception','failure'].map(k=>[k,rows.reduce((n,r)=>n+Number(r.sides.treatment.status===k),0)]));
const comparable=rows.filter(r=>!['failure'].includes(r.sides.baseline.status)&&!['failure'].includes(r.sides.treatment.status));
const sameResult=comparable.filter(r=>JSON.stringify(r.sides.baseline.run.result)===JSON.stringify(r.sides.treatment.run.result)).length;
const summarize=(items,side)=>Object.fromEntries(['normal','review-required','blocked'].map(k=>[k,items.reduce((n,r)=>n+Number(r.sides[side].run?.result?.kind===k),0)]));
const baseManifest=rows.find(r=>r.sides.baseline.run)?.sides.baseline.run.manifest;
const treatmentManifest=rows.find(r=>r.sides.treatment.run)?.sides.treatment.run.manifest;
const withoutCompetition=manifest=>{const copy=structuredClone(manifest);delete copy.competitionStations;return copy;};
const scopeProblems=[];
if(baseManifest&&treatmentManifest){
  if(baseManifest.stationCount!==59||treatmentManifest.stationCount!==59||baseManifest.competitionStations.length!==59||treatmentManifest.competitionStations.length!==50||
    JSON.stringify(baseManifest.competitionStations.filter(s=>!treatmentManifest.competitionStations.includes(s)))!==JSON.stringify(g9.stations.slice().sort()))scopeProblems.push('competition membership mismatch');
  if(JSON.stringify(withoutCompetition(baseManifest))!==JSON.stringify(withoutCompetition(treatmentManifest)))scopeProblems.push('manifest differs outside competition scope');
}else scopeProblems.push('manifest unavailable because no run succeeded on at least one side');
const dirtyAfter=execFileSync('git',['status','--porcelain'],{cwd:repository,encoding:'utf8'}).trim();
if(execFileSync('git',['rev-parse','HEAD'],{cwd:repository,encoding:'utf8'}).trim()!==executingSha||dirtyAfter)scopeProblems.push('repository changed during execution');
const output={experiment:'phase4-g9-endpoint-plumbing-v1',status:'descriptive pilot; not a gameplay-effect estimate',
  provenance:{base:'b049321019d5f87c40a001852d0858a207258c6b',executingSha,dirtyStatus:'clean',dirtyAfter:dirtyAfter?'dirty':'clean',groupsFile:'experiments/board-station-access/groups-rhk.json',g9Stations:g9.stations,
    g9FileSha256:createHash('sha256').update(readFileSync(new URL('../../board-station-access/groups-rhk.json',import.meta.url))).digest('hex')},
  invariants:{physicalStations:59,scheduleOptions,walks:'all existing scheduled stops and physical walking links',starts,facilities,clock,K:8,Q:16,movementPoints:0,
    regions:syntheticRegionConfig,baselineCompetitionStations:competitionStations,treatmentCompetitionStations:eligibleStations,
    competitionEndpointsRemoved:g9.stations.length,physicalStopsBoardableAndObservable:true},
  design:{teams:[2,3],scenarioSource:'defaultBoardScenarios(5)',pairs:rows.length,axis:'P03 vs P03, G9 endpoint eligibility excluded only in treatment',
    knownInertness:'With fixed starts and facilities all in both competition sets, eligibility is only consulted for capture contact; excluded G9 stops remain physically boardable and observable. This plumbing pilot is structurally inert for outcomes under these encounters. It does not establish a gameplay effect.'},
  pairedSummary:{denominator:rows.length,baseline:counts,treatment:treatmentCounts,comparableNonFailurePairs:comparable.length,scopeProblems,
    identicalSettledOrPendingResults:sameResult,baselineOutcomeKinds:summarize(rows,'baseline'),treatmentOutcomeKinds:summarize(rows,'treatment')},
  pairs:rows};
console.log(JSON.stringify(output));
if(rows.some(r=>r.sides.baseline.status==='failure'||r.sides.treatment.status==='failure')||sameResult!==comparable.length||scopeProblems.length)process.exitCode=1;
