import {createBoardMatch} from '../../engine/phase4-baseline/board-match.mjs';
import {first59Settings} from './first-59-integrated.mjs';
import {matchMetricRow} from './expanded-visit-report.mjs';
import {pairedSummary} from './paired-summary.mjs';
import {performance} from 'node:perf_hooks';
export const modes=['lookahead','public-control','public-greedy','avoidance'];
// One-factor changes around the reference profile. Not a full factorial.
export const profiles=[
 {id:'reference',issue:1,frequency:300,placement:'near'},
 {id:'later',issue:600,frequency:300,placement:'near'},
 {id:'frequent',issue:1,frequency:60,placement:'near'},
 {id:'original',issue:1,frequency:300,placement:'original'}
];
export function settingsFor(profile,mode,teamCount){
 const {base,researchLoop}=first59Settings();
 const stations=base.board.input.stations;
 const publicationOffsets=[...new Set([profile.issue,...Array.from({length:Math.floor(1799/profile.frequency)},(_,i)=>(i+1)*profile.frequency)])].sort((a,b)=>a-b);
 return {...base,starts:profile.placement==='near'?{...base.starts,hunters:['jr_ibaraki','jr_shimamoto']}:base.starts,facilities:stations,
 regionConfig:{...base.regionConfig,publicationOffsets,observationDelaySeconds:0},
 researchLoop:{...researchLoop,longVisitMode:true,optimizeVisits:true,issueOffset:profile.issue,deadlineOffset:profile.issue+600,noticeOffset:profile.issue+660,
 templates:['hk_takatsukishi','jr_ibaraki'].map(s=>({id:'visit-'+s,kind:'visit-any',stationIds:[s]})),allowThreeTeams:teamCount===3,runnerMode:mode,
 ...(mode==='lookahead'?{}:{hunterPublicMode:'synthetic-event-regions-v1'})}};
}
export function runBalanceCase({profile,mode,teamCount,seed,encounter='verified',predictionOptions={}}){
 if(!profiles.some(p=>p.id===profile.id)||!modes.includes(mode)||![2,3].includes(teamCount)||!Number.isSafeInteger(seed))throw new TypeError('case');
 const settings=settingsFor(profile,mode,teamCount);
 Object.assign(settings.researchLoop,predictionOptions);
 const key=JSON.stringify([profile.id,teamCount,seed,encounter]),before=process.memoryUsage(),begin=performance.now();
 const match=createBoardMatch(settings)({teamCount,seed,encounter}),r=match.result;
 const elapsedMs=performance.now()-begin,after=process.memoryUsage();
 const normal=r.kind==='normal'&&!r.timeline.some(e=>e.kind==='settlement'&&e.status==='exception');
 const metric=fn=>matchMetricRow({key,result:r,value:normal?fn(r.innings):null});
 const reasons={},failures={},proposalStatuses={};let forecastWork=0,forecastCalls=0,frames=0;
 for(const i of r.boardInnings){
   const status=i.researchProposalTrace?.internalStatus??'not-reached';proposalStatuses[status]=(proposalStatuses[status]??0)+1;
   frames+=(i.hunterNotices??[]).length;
   for(const a of i.runnerAvoidanceActions??[]){
     if(!a.allowedIds.includes(a.actionId))throw new Error('illegal avoidance choice');
     reasons[a.reason]=(reasons[a.reason]??0)+1;
     const d=a.diagnostics;if(d){forecastWork+=d.forecastWork;forecastCalls+=d.forecastCalls;for(const f of d.failureKinds)failures[f.kind]=(failures[f.kind]??0)+1;}
   }
 }
 // Keep actual base-score fields separate from mission counts. Three-team
 // allocation uses the engine's exact numerator and denominator.
 const roleAudit=normal?r.innings.map(i=>({inning:i.inning,runner:i.runner,hunters:i.hunters??[i.hunter],L:i.L,T:i.T,
   achieved:i.main.filter(m=>m.result?.status==='achieved').length,score:i.score,...(i.allocation?{allocation:i.allocation}:{})})):null;
 const teamTotals=normal&&teamCount===3?{denominator:r.scoreUnitDenominator,runner:r.runnerTotals,hunter:r.hunterTotals}:null;
 return {profile:profile.id,mode,teamCount,seed,encounter,kind:r.kind,reason:r.reason,roleAudit,teamTotals,
 metrics:{issued:metric(is=>is.reduce((n,i)=>n+i.main.filter(m=>m.start<i.terminal).length,0)),achieved:metric(is=>is.reduce((n,i)=>n+i.main.filter(m=>m.result?.status==='achieved').length,0)),survival:metric(is=>is.reduce((n,i)=>n+i.L,0)),captures:metric(is=>is.filter(i=>i.reason==='capture').length)},
 reasons,failures,proposalStatuses,forecastCalls,forecastWork,frames,measurements:{elapsedMs,heapBefore:before.heapUsed,heapAfter:after.heapUsed,rssBefore:before.rss,rssAfter:after.rss,processMaxRssKiB:process.resourceUsage().maxRSS},
 audit:{innings:r.innings,ledger:r.ledger,actions:r.boardInnings.map(i=>i.events.filter(e=>e.kind==='action'))}};
}
export function summarizeBalance(rows){
 const out=[];
 for(const profile of profiles)for(const teamCount of [2,3]){
   const group=rows.filter(r=>r.profile===profile.id&&r.teamCount===teamCount);
   if(!group.length)continue;
   for(const [control,treatment] of [['lookahead','public-control'],['public-control','public-greedy'],['public-greedy','avoidance'],['lookahead','avoidance']]){
     const a=group.filter(r=>r.mode===control),b=group.filter(r=>r.mode===treatment);
     if(!a.length||!b.length)continue;
     out.push({profile:profile.id,teamCount,control,treatment,metrics:Object.fromEntries(['issued','achieved','survival','captures'].map(k=>[k,pairedSummary(a.map(r=>r.metrics[k]),b.map(r=>r.metrics[k]))]))});
   }
 }
 return out;
}
