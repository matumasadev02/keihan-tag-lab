// Offline fixed public history replay. No model, network, actual-position input or issuance.
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {performance} from 'node:perf_hooks';
import {createBoardMatch} from '../../engine/phase4-baseline/board-match.mjs';
import {profiles,settingsFor} from './long-balance.mjs';
import {convertRegionHistory} from '../phase5-missions/public-region-history.mjs';
import {buildLateCatalogue} from '../phase5-missions/late-catalogue.mjs';
import {proposeVerifiedVisit} from '../phase5-missions/verified-m2-pipeline.mjs';
import {makeReplayRequest,replayM3} from '../phase5-missions/m3-replay.mjs';
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const seed=100054;
const response=ids=>({status:'ok',text:JSON.stringify({candidateIds:ids})});
export const plan=Object.freeze({schema:'phase5-m3-59-replay-v1',finalLocked:true,seed,profiles:['reference','original'],teams:[2,3],offsets:[1,600],window:600,catalogues:['fixed','expanded'],cases:['all','first','empty','invalid','unavailable','cost-limit']});
export function compareInput(input){
 const request=makeReplayRequest(input),ids=request.candidateIds;
 const responses=[response(ids),response(ids.slice(0,1)),response([]),{status:'ok',text:'invalid'}, {status:'unavailable',text:null},{status:'cost-limit',text:null}];
 const start=performance.now(),control=proposeVerifiedVisit(input),controlMs=performance.now()-start;
 const rows=responses.map((res,i)=>{
   const begin=performance.now(),x=replayM3(input,res),elapsedMs=performance.now()-begin;
   const invariant=replayM3({...input,privateActualStation:'synthetic-other',privateSub:'synthetic-other'},res);
   if(JSON.stringify(invariant)!==JSON.stringify(x))throw Error('secret-field invariance');
   if(['all','invalid','unavailable','cost-limit'].includes(plan.cases[i])&&JSON.stringify(x.result)!==JSON.stringify(control))throw Error('M2 control mismatch');
   if(plan.cases[i]==='empty'&&x.result.publicOutput.proposal!==null)throw Error('empty replay proposed');
   return {case:plan.cases[i],response:res,replayStatus:x.replayStatus,internalStatus:x.result.internalStatus,publicOutput:x.result.publicOutput,nextSeed:x.result.nextSeed,verifiedCount:x.result.diagnostics?.scored?.length??null,metricNodes:x.result.diagnostics?.metricNodes??null,totalNodes:x.result.diagnostics?.totalNodes??null,elapsedMs};
 });
 return {request,requestHash:hash(request),control:{internalStatus:control.internalStatus,publicOutput:control.publicOutput,nextSeed:control.nextSeed,verifiedCount:control.diagnostics?.scored?.length??null,metricNodes:control.diagnostics?.metricNodes??null,totalNodes:control.diagnostics?.totalNodes??null,elapsedMs:controlMs},rows};
}
function inputFor(settings,i,at,templates){
 const c=settings.researchLoop;
 return {board:settings.board,at,start:i.start,cap:i.start+settings.clock.T,deadline:at+plan.window,
  initialStations:c.initialStations,waitSeconds:settings.clock.waitSeconds,maxStations:59,
  slot:0,seed,method:'M2a',weights:c.weights,targetDifficulty:500,inningId:i.inning,runner:i.runner,
  regions:settings.regionConfig.regions,frames:i.regionNotices.filter(f=>f.slot<=at).map(frame=>({inningId:i.inning,frame})),pois:[],templates,
  maxStates:c.maxStates,maxSets:c.maxSets,strictInterior:true,eventMode:true,longVisitMode:true,optimize:true,includeDiagnostics:true,
  maxMetricNodes:50000,maxTotalNodes:10000,maxTotalSets:10000};
}
export function run(){
 const records=[],matches=[];
 for(const profile of plan.profiles)for(const teamCount of plan.teams){
   const settings=settingsFor(profiles.find(p=>p.id===profile),'public-greedy',teamCount);
   settings.regionConfig.publicationOffsets=[1,300,600,900,1200,1500];
   Object.assign(settings.researchLoop,{hunterMode:'belief',aggregatePredictionContext:true,maxPredictionStates:20000,maxMetricNodes:50000});
   const r=createBoardMatch(settings)({teamCount,seed,encounter:'verified'}).result;
   const normal=r.kind==='normal'&&!r.timeline.some(e=>e.kind==='settlement'&&e.status==='exception');
   matches.push({profile,teamCount,normal,kind:r.kind,reason:r.reason,innings:r.boardInnings.length});
   for(let j=0;j<teamCount;j++)for(const offset of plan.offsets){
     const i=r.boardInnings[j],at=(i?.start??0)+offset;
     for(const catalogue of plan.catalogues){
       const key={profile,teamCount,inning:j+1,offset,catalogue};
       if(!normal||!i||i.events.at(-1).at<=at){records.push({...key,status:normal?'not-reached':'abnormal-match'});continue;}
       let input=inputFor(settings,i,at,settings.researchLoop.templates);
       let expanded=null;
       if(catalogue==='expanded'){
         const history=convertRegionHistory({inningId:i.inning,runner:i.runner,at,start:i.start,absolute:true,stations:settings.board.input.stations,regions:input.regions,frames:input.frames,maxStations:59});
         expanded=buildLateCatalogue({...input,history,maxMetricNodes:50000});
         if(expanded.kind!=='complete'){records.push({...key,status:expanded.kind,expanded});continue;}
         input={...input,templates:expanded.templates};
       }
       records.push({...key,status:'compared',publicHistoryHash:hash(input.frames),catalogueHash:hash(input.templates),expanded,comparison:compareInput(input)});
     }
   }
 }
 const expected=plan.profiles.length*(2+3)*plan.offsets.length*plan.catalogues.length;
 if(records.length!==expected)throw Error('missing planned history');
 const summary=plan.catalogues.flatMap(catalogue=>plan.teams.flatMap(teamCount=>plan.cases.map(c=>{
   const all=records.filter(r=>r.catalogue===catalogue&&r.teamCount===teamCount),compared=all.filter(r=>r.status==='compared');
   const rows=compared.map(r=>r.comparison.rows.find(x=>x.case===c));
   return {catalogue,teamCount,case:c,expected:all.length,compared:rows.length,proposed:rows.filter(x=>x.publicOutput.proposal!==null).length,controlProposed:compared.filter(r=>r.comparison.control.publicOutput.proposal!==null).length,notCompared:all.length-rows.length};
 })));
 return {schema:plan.schema,plan,planHash:hash(plan),environment:{node:process.version,platform:process.platform,arch:process.arch},matches,records,summary,adoption:'offline-replay-only'};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)console.log(JSON.stringify(run()));
