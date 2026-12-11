import {createBoardMatch} from '../../engine/phase4-baseline/board-match.mjs';
import {pairedSummary} from './paired-summary.mjs';
import {matchMetricRow} from './expanded-visit-report.mjs';
import {conditions,researchSettings} from './four-condition-match.mjs';
import {pathToFileURL} from 'node:url';
export function runFourConditionCapture(){
 const base=researchSettings(),settings={...base,facilities:[...base.board.competitionStations]};
 const seeds=[100024,100025,100026,100027];
 const rows=conditions.map(({id,...change})=>{
   const run=createBoardMatch({...settings,researchLoop:{...settings.researchLoop,...change}});
   const trials=seeds.map(seed=>{
     const scenario={teamCount:2,seed,encounter:'verified'},key=JSON.stringify(scenario);
     const match=run(scenario),r=match.result;
     const normal=r.kind==='normal'&&!r.timeline.some(e=>e.kind==='settlement'&&e.status==='exception');
     const metric=fn=>matchMetricRow({key,result:r,value:normal?fn(r.innings):null});
     return {match,achieved:metric(is=>is.reduce((s,i)=>s+i.main.filter(m=>m.result?.status==='achieved').length,0)),
       survival:metric(is=>is.reduce((s,i)=>s+i.L,0)),captures:metric(is=>is.filter(i=>i.reason==='capture').length)};
   });
   return {id,trials};
 });
 const summaries=rows.map(r=>{
   const normal=r.trials.filter(t=>t.achieved.state==='normal');
   return {id:r.id,normalMatches:normal.length,issued:normal.reduce((s,t)=>s+t.match.result.innings.reduce((n,i)=>n+i.main.filter(m=>m.start<i.terminal).length,0),0),
     totals:Object.fromEntries(['achieved','survival','captures'].map(k=>[k,normal.reduce((s,t)=>s+t[k].value,0)])),
     paired:Object.fromEntries(['achieved','survival','captures'].map(k=>[k,pairedSummary(rows[0].trials.map(t=>t[k]),r.trials.map(t=>t[k]))]))};
 });
 return {schema:'phase5-four-condition-capture-v1',settings,seeds,rows,summaries};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)console.log(JSON.stringify(runFourConditionCapture(),null,2));
