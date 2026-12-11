import {createBoardMatch} from '../../engine/phase4-baseline/board-match.mjs';
import {railSettings} from './rail-four-condition.mjs';
import {conditions} from './four-condition-match.mjs';
import {matchMetricRow} from './expanded-visit-report.mjs';
import {pairedSummary} from './paired-summary.mjs';
import {pathToFileURL} from 'node:url';
export function threeTeamSettings(){
 const base=railSettings(),extra=base.board.input.trips.filter(t=>t.stops[0].departure<14).map(t=>({...t,tripId:'third-'+t.tripId,stops:t.stops.map(s=>({...s,arrival:s.arrival+34,departure:s.departure+34}))}));
 return {...base,clock:{...base.clock,deadline:60},board:{...base.board,input:{...base.board.input,horizon:60,trips:[...base.board.input.trips,...extra]}},researchLoop:{...base.researchLoop,allowThreeTeams:true}};
}
export function runRailThreeTeam({encounter='denied'}={}){
 const base=threeTeamSettings(),settings={...base,facilities:encounter==='verified'?[...base.board.competitionStations]:[]};
 const seeds=[100032,100033,100034,100035],rows=conditions.map(({id,...change})=>{
   const run=createBoardMatch({...settings,researchLoop:{...settings.researchLoop,...change}});
   return {id,trials:seeds.map(seed=>{
     const scenario={teamCount:3,seed,encounter},key=JSON.stringify(scenario),match=run(scenario),r=match.result;
     const normal=r.kind==='normal'&&!r.timeline.some(e=>e.kind==='settlement'&&e.status==='exception');
     const metric=fn=>matchMetricRow({key,result:r,value:normal?fn(r.innings):null});
     return {match,issued:metric(is=>is.reduce((s,i)=>s+i.main.filter(m=>m.start<i.terminal).length,0)),
       achieved:metric(is=>is.reduce((s,i)=>s+i.main.filter(m=>m.result?.status==='achieved').length,0)),
       survival:metric(is=>is.reduce((s,i)=>s+i.L,0)),captures:metric(is=>is.filter(i=>i.reason==='capture').length)};
   })};
 });
 const metrics=['issued','achieved','survival','captures'];
 const summaries=rows.map(row=>({id:row.id,normalMatches:row.trials.filter(t=>t.achieved.state==='normal').length,
   totals:Object.fromEntries(metrics.map(k=>[k,row.trials.filter(t=>t[k].state==='normal').reduce((s,t)=>s+t[k].value,0)])),
   railActions:row.trials.reduce((s,t)=>s+t.match.result.boardInnings.flatMap(i=>i.events).filter(e=>e.kind==='action'&&e.position.mode==='on-train').length,0),
   paired:Object.fromEntries(metrics.map(k=>[k,pairedSummary(rows[0].trials.map(t=>t[k]),row.trials.map(t=>t[k]))])),
   nonnormal:row.trials.filter(t=>t.achieved.state!=='normal').map(t=>({seed:t.match.scenario.seed,reason:t.match.result.reason}))}));
 return {schema:'phase5-rail-three-team-v1',settings,seeds,encounter,rows,summaries};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)console.log(JSON.stringify(runRailThreeTeam({encounter:process.argv.includes('--capture')?'verified':'denied'}),null,2));
