import {createBoardMatch} from '../../engine/phase4-baseline/board-match.mjs';
import {railSettings} from './rail-four-condition.mjs';
import {pairedSummary} from './paired-summary.mjs';
import {matchMetricRow} from './expanded-visit-report.mjs';
import {pathToFileURL} from 'node:url';
export function runRailWeightMatch(){
 const base=railSettings(),seeds=[100036,100037,100038,100039];
 const rows=[];
 for(const encounter of ['denied','verified'])for(const hunterMode of ['baseline','belief']){
   const settings={...base,facilities:encounter==='verified'?[...base.board.competitionStations]:[]};
   for(const [weightId,weights] of [['balanced',[1,1,1]],['difficulty',[4,1,1]]]){
     const run=createBoardMatch({...settings,researchLoop:{...settings.researchLoop,missionMode:'M2a',hunterMode,weights,targetDifficulty:500}});
     const trials=seeds.map(seed=>{
       const scenario={teamCount:2,seed,encounter},key=JSON.stringify(scenario),match=run(scenario),r=match.result;
       const normal=r.kind==='normal'&&!r.timeline.some(e=>e.kind==='settlement'&&e.status==='exception');
       const metric=fn=>matchMetricRow({key,result:r,value:normal?fn(r.innings):null});
       return {match,issued:metric(is=>is.reduce((s,i)=>s+i.main.filter(m=>m.start<i.terminal).length,0)),
         achieved:metric(is=>is.reduce((s,i)=>s+i.main.filter(m=>m.result?.status==='achieved').length,0)),
         survival:metric(is=>is.reduce((s,i)=>s+i.L,0)),captures:metric(is=>is.filter(i=>i.reason==='capture').length)};
     });
     rows.push({encounter,hunterMode,weightId,weights,trials});
   }
 }
 const keys=['issued','achieved','survival','captures'];
 const summaries=rows.map(row=>{
   const control=rows.find(x=>x.encounter===row.encounter&&x.hunterMode===row.hunterMode&&x.weightId==='balanced');
   const normal=row.trials.filter(t=>t.achieved.state==='normal');
   return {encounter:row.encounter,hunterMode:row.hunterMode,weightId:row.weightId,normalMatches:normal.length,
     totals:Object.fromEntries(keys.map(k=>[k,normal.reduce((s,t)=>s+t[k].value,0)])),
     paired:Object.fromEntries(keys.map(k=>[k,pairedSummary(control.trials.map(t=>t[k]),row.trials.map(t=>t[k]))])),
     nonnormal:row.trials.filter(t=>t.achieved.state!=='normal').map(t=>({seed:t.match.scenario.seed,reason:t.match.result.reason}))};
 });
 return {schema:'phase5-weight-match-v1',seeds,rows,summaries};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)console.log(JSON.stringify(runRailWeightMatch(),null,2));
