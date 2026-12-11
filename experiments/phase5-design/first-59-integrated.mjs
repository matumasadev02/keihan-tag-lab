import {performance} from 'node:perf_hooks';
import {pathToFileURL} from 'node:url';
import {createBoardMatch} from '../../engine/phase4-baseline/board-match.mjs';
import {prepareFirst59Match} from './first-59-match-plan.mjs';
export function first59Settings(){
 const p=prepareFirst59Match(),{mainMission,...base}=p.base;
 const researchLoop={...p.research,fixedStation:base.starts.runner,eventMode:true,maxTotalNodes:10000,maxTotalSets:10000};
 return {p,base,researchLoop};
}
export function runFirst59Integrated({encounter='denied'}={}){
 const {p,base,researchLoop}=first59Settings(),scenario={...p.scenario,encounter};
 const conditions=[
   {id:'fixed-baseline',missionMode:'fixed',hunterMode:'baseline',runnerMode:'baseline'},
   {id:'dynamic-baseline',missionMode:'M2a',hunterMode:'baseline',runnerMode:'lookahead'},
   {id:'fixed-belief',missionMode:'fixed',hunterMode:'belief',runnerMode:'baseline'},
   {id:'dynamic-belief',missionMode:'M2a',hunterMode:'belief',runnerMode:'lookahead'}
 ];
 const trials=conditions.map(({id,...change})=>{
   const begin=performance.now(),before=process.memoryUsage();
   const match=createBoardMatch({...base,researchLoop:{...researchLoop,...change}})(scenario);
   const after=process.memoryUsage(),elapsedMs=performance.now()-begin,r=match.result;
   const normal=r.kind==='normal'&&!r.timeline.some(e=>e.kind==='settlement'&&e.status==='exception');
   const counts={};
   for(const i of r.boardInnings)for(const a of i.researchActions)counts[a.reason]=(counts[a.reason]??0)+1;
   return {id,match,metrics:{normal,issued:normal?r.innings.reduce((s,i)=>s+i.main.filter(m=>m.start<i.terminal).length,0):null,
     achieved:normal?r.innings.reduce((s,i)=>s+i.main.filter(m=>m.result?.status==='achieved').length,0):null,
     captures:normal?r.innings.filter(i=>i.reason==='capture').length:null,
     survival:normal?r.innings.reduce((s,i)=>s+i.L,0):null,
     proposalStatuses:r.boardInnings.map(i=>i.researchProposalTrace?.internalStatus??'not-reached'),
     proposalDiagnostics:r.boardInnings.map(i=>i.researchProposalTrace?.diagnostics??null),
     hunterReasons:counts,railActions:r.boardInnings.flatMap(i=>i.events).filter(e=>e.kind==='action'&&e.position.mode==='on-train').length},
     measurements:{elapsedMs,heapBefore:before.heapUsed,heapAfter:after.heapUsed,rssBefore:before.rss,rssAfter:after.rss,processMaxRssKiB:process.resourceUsage().maxRSS}};
 });
 return {schema:'phase5-first-59-integrated-v1',scenario,trials,environment:{node:process.version,platform:process.platform,arch:process.arch}};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)console.log(JSON.stringify(runFirst59Integrated({encounter:process.argv.includes('--capture')?'verified':'denied'}),null,2));
