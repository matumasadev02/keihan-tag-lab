import assert from 'node:assert/strict';
import {createBoardMatch} from '../../engine/phase4-baseline/board-match.mjs';
import {railSettings} from './rail-four-condition.mjs';
import {matchMetricRow} from './expanded-visit-report.mjs';
import {pairedSummary} from './paired-summary.mjs';
const base=railSettings(),seeds=[100040,100041,100042,100043],summaries=[];
for(const encounter of ['denied','verified'])for(const hunterMode of ['baseline','belief']){
 const settings={...base,facilities:encounter==='verified'?[...base.board.competitionStations]:[]};
 const rows=['baseline','lookahead'].map(runnerMode=>{
   const run=createBoardMatch({...settings,researchLoop:{...settings.researchLoop,missionMode:'M2a',hunterMode,runnerMode}});
   return seeds.map(seed=>{
     const scenario={teamCount:2,seed,encounter},key=JSON.stringify(scenario),match=run(scenario),r=match.result;
     const normal=r.kind==='normal'&&!r.timeline.some(e=>e.kind==='settlement'&&e.status==='exception');
     const metric=fn=>matchMetricRow({key,result:r,value:normal?fn(r.innings):null});
     if(encounter==='denied')assert.ok(normal);
     assert.deepEqual(run(scenario),match);
     for(const i of r.innings)for(const m of i.main)if(m.result?.status==='achieved')assert.ok(m.result.t>m.start&&m.result.t<m.deadline&&m.result.t<i.terminal);
     return {achieved:metric(is=>is.reduce((s,i)=>s+i.main.filter(m=>m.result?.status==='achieved').length,0)),survival:metric(is=>is.reduce((s,i)=>s+i.L,0))};
   });
 });
 summaries.push({encounter,hunterMode,achieved:pairedSummary(rows[0].map(x=>x.achieved),rows[1].map(x=>x.achieved)),survival:pairedSummary(rows[0].map(x=>x.survival),rows[1].map(x=>x.survival))});
}
console.log('RUNNER_LOOKAHEAD_MATCH '+JSON.stringify(summaries.map(s=>({encounter:s.encounter,hunterMode:s.hunterMode,pairs:s.achieved.completePairs,achievementDifference:s.achieved.meanDifference,survivalDifference:s.survival.meanDifference}))));
