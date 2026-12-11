import {createBoardMatch} from '../../engine/phase4-baseline/board-match.mjs';
import {matchMetricRow} from './expanded-visit-report.mjs';
import {pairedSummary} from './paired-summary.mjs';
import {pathToFileURL} from 'node:url';
export function researchSettings(){
 const stations=['a','b','c','d'],regions={west:['a','b'],east:['c','d']};
 const walks=[['a','b'],['b','a'],['b','c'],['c','b'],['c','d'],['d','c']].map(([fromStationId,toStationId])=>({linkId:fromStationId+toStationId,fromStationId,toStationId,duration:2}));
 const board={kind:'synthetic-board-input',input:{horizon:40,stations,trips:[],walks,buffers:{initial:0,walk:1,samePlatform:1,differentPlatform:1}},competitionStations:stations,realTimetableVerified:false};
 return {board,clock:{deadline:40,h0:2,T:12,W:2,V:1,waitSeconds:1},starts:{runner:'a',hunters:['c','d']},facilities:[],K:8,Q:16,
   policyByRole:{runner:'P04',hunter:'P02'},regionConfig:{regions,publicationOffsets:[3,6],observationDelaySeconds:0,maxAgeSeconds:2},
   researchLoop:{missionMode:'fixed',hunterMode:'baseline',issueOffset:3,deadlineOffset:8,noticeOffset:9,fixedStation:'b',
    initialStations:['a','b'],templates:['a','b','c','d'].map(s=>({id:s,kind:'visit-any',stationIds:[s]})),
    weights:[1,1,1],targetDifficulty:500,maxStates:10000,maxSets:10000}};
}
export const conditions=[
 {id:'fixed-baseline',missionMode:'fixed',hunterMode:'baseline'},
 {id:'dynamic-baseline',missionMode:'M2a',hunterMode:'baseline'},
 {id:'fixed-belief',missionMode:'fixed',hunterMode:'belief'},
 {id:'dynamic-belief',missionMode:'M2a',hunterMode:'belief'}
];
export function runFourCondition(){
 const settings=researchSettings(),seeds=[100024,100025,100026,100027];
 const rows=conditions.map(({id,...change})=>{
   const run=createBoardMatch({...settings,researchLoop:{...settings.researchLoop,...change}});
   const trials=seeds.map(seed=>{
     const scenario={teamCount:2,seed,encounter:'denied'},key=JSON.stringify(scenario),match=run(scenario),r=match.result;
     const normal=r.kind==='normal'&&!r.timeline.some(e=>e.kind==='settlement'&&e.status==='exception');
     const count=normal?r.innings.reduce((s,i)=>s+i.main.filter(m=>m.result?.status==='achieved').length,0):null;
     return {metric:matchMetricRow({key,result:r,value:count}),match};
   });
   return {id,trials,issued:trials.reduce((s,t)=>s+t.match.result.boardInnings.filter(i=>i.researchProposalTrace?.proposal).length,0)};
 });
 const baseline=rows[0].trials.map(t=>t.metric);
 const summaries=rows.map(r=>({id:r.id,issued:r.issued,achieved:r.trials.reduce((s,t)=>s+(t.metric.value??0),0),summary:pairedSummary(baseline,r.trials.map(t=>t.metric))}));
 return {schema:'phase5-four-condition-v1',settings,seeds,rows,summaries};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)console.log(JSON.stringify(runFourCondition(),null,2));
