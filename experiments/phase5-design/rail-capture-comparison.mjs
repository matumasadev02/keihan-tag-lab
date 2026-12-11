import {createBoardMatch} from '../../engine/phase4-baseline/board-match.mjs';
import {railSettings} from './rail-four-condition.mjs';
import {conditions} from './four-condition-match.mjs';
import {pairedSummary} from './paired-summary.mjs';
import {matchMetricRow} from './expanded-visit-report.mjs';
import {pathToFileURL} from 'node:url';
export function runRailCapture(){
 const base=railSettings(),settings={...base,facilities:[...base.board.competitionStations]},seeds=[100028,100029,100030,100031];
 const rows=conditions.map(({id,...change})=>{
   const run=createBoardMatch({...settings,researchLoop:{...settings.researchLoop,...change}});
   return {id,trials:seeds.map(seed=>{
     const scenario={teamCount:2,seed,encounter:'verified'},key=JSON.stringify(scenario),match=run(scenario),r=match.result;
     const normal=r.kind==='normal'&&!r.timeline.some(e=>e.kind==='settlement'&&e.status==='exception');
     const metric=fn=>matchMetricRow({key,result:r,value:normal?fn(r.innings):null});
     return {match,issued:metric(is=>is.reduce((s,i)=>s+i.main.filter(m=>m.start<i.terminal).length,0)),
       achieved:metric(is=>is.reduce((s,i)=>s+i.main.filter(m=>m.result?.status==='achieved').length,0)),
       survival:metric(is=>is.reduce((s,i)=>s+i.L,0)),captures:metric(is=>is.filter(i=>i.reason==='capture').length)};
   })};
 });
 const metrics=['issued','achieved','survival','captures'];
 const summaries=rows.map(r=>{
   const normal=r.trials.filter(t=>t.achieved.state==='normal');
   return {id:r.id,normalMatches:normal.length,totals:Object.fromEntries(metrics.map(k=>[k,normal.reduce((s,t)=>s+t[k].value,0)])),
     railActions:r.trials.reduce((s,t)=>s+t.match.result.boardInnings.flatMap(i=>i.events).filter(e=>e.kind==='action'&&e.position.mode==='on-train').length,0),
     paired:Object.fromEntries(metrics.map(k=>[k,pairedSummary(rows[0].trials.map(t=>t[k]),r.trials.map(t=>t[k]))])),
     nonnormal:r.trials.filter(t=>t.achieved.state!=='normal').map(t=>({seed:t.match.scenario.seed,kind:t.match.result.kind,reason:t.match.result.reason}))};
 });
 return {schema:'phase5-rail-capture-v1',settings,seeds,rows,summaries};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)console.log(JSON.stringify(runRailCapture(),null,2));
