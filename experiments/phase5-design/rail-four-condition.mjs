import {createBoardMatch} from '../../engine/phase4-baseline/board-match.mjs';
import {researchSettings,conditions} from './four-condition-match.mjs';
import {proposeVerifiedVisit} from '../phase5-missions/verified-m2-pipeline.mjs';
import {matchMetricRow} from './expanded-visit-report.mjs';
import {pairedSummary} from './paired-summary.mjs';
import {pathToFileURL} from 'node:url';
export function railSettings(){
 const base=researchSettings(),stations=base.board.input.stations;
 const stop=(stationId,at,canBoard,canAlight)=>({stationId,arrival:at,departure:at,canBoard,canAlight,platformId:'p'});
 const trips=[2,19].flatMap(start=>[['a','b',0,2],['b','c',3,5],['c','d',5,7],['c','b',1,3]].map(([from,to,dep,arr],i)=>({tripId:'t'+start+'-'+i,serviceId:'s'+i,stops:[stop(from,start+dep,true,false),stop(to,start+arr,false,true)]})));
 const singles=stations.map(s=>({id:s,kind:'visit-any',stationIds:[s]}));
 const pairs=stations.flatMap((s,i)=>stations.slice(i+1).map(t=>({id:s+t,kind:'visit-any',stationIds:[s,t]})));
 return {...base,board:{...base.board,input:{...base.board.input,trips}},researchLoop:{...base.researchLoop,templates:[...singles,...pairs]}};
}
export function runRailFourCondition(){
 const settings=railSettings(),seeds=[100028,100029,100030,100031],rows=[];
 for(const {id,...change} of conditions){
   const run=createBoardMatch({...settings,researchLoop:{...settings.researchLoop,...change}});
   const trials=seeds.map(seed=>{
     const scenario={teamCount:2,seed,encounter:'denied'},key=JSON.stringify(scenario),match=run(scenario),result=match.result;
     const normal=result.kind==='normal'&&!result.timeline.some(e=>e.kind==='settlement'&&e.status==='exception');
     const value=normal?result.innings.reduce((s,i)=>s+i.main.filter(m=>m.result?.status==='achieved').length,0):null;
     return {match,metric:matchMetricRow({key,result,value})};
   });
   rows.push({id,trials});
 }
 const summaries=rows.map(r=>({id:r.id,issued:r.trials.filter(t=>t.metric.state==='normal').reduce((s,t)=>s+t.match.result.innings.reduce((n,i)=>n+i.main.filter(m=>m.start<i.terminal).length,0),0),
 achieved:r.trials.filter(t=>t.metric.state==='normal').reduce((s,t)=>s+t.metric.value,0),
 railActions:r.trials.reduce((s,t)=>s+t.match.result.boardInnings.flatMap(i=>i.events).filter(e=>e.kind==='action'&&e.position.mode==='on-train').length,0),
 summary:pairedSummary(rows[0].trials.map(t=>t.metric),r.trials.map(t=>t.metric))}));
 // Same public histories, same candidates and scores, grouped by number of
 // target stations. No private position, no counterfactual game outcomes.
 const cfg=settings.researchLoop;
 const audits=rows[1].trials.flatMap(t=>t.match.result.boardInnings.map(i=>{
   const at=i.start+cfg.issueOffset;
   const r=proposeVerifiedVisit({board:settings.board,start:i.start,at,deadline:i.start+cfg.deadlineOffset,cap:i.start+settings.clock.T,slot:0,seed:0,method:'M2a',weights:cfg.weights,targetDifficulty:cfg.targetDifficulty,initialStations:cfg.initialStations,inningId:i.inning,runner:i.runner,regions:settings.regionConfig.regions,frames:i.regionNotices.filter(f=>f.slot<=at).map(frame=>({inningId:i.inning,frame})),pois:[],templates:cfg.templates,strictInterior:true,includeDiagnostics:true});
   return {inning:i.inning,seed:t.match.scenario.seed,status:r.internalStatus,diagnostics:r.diagnostics};
 }));
 const groups=[1,2].map(size=>{
   const ids=new Set(cfg.templates.filter(t=>t.stationIds.length===size).map(t=>t.id));
   const scores=audits.flatMap(a=>a.diagnostics?.scored??[]).filter(c=>ids.has(c.id));
   return {size,slots:audits.filter(a=>a.diagnostics?.scored.some(c=>ids.has(c.id))).length,count:scores.length,mean:scores.length?[0,1,2].map(j=>scores.reduce((s,c)=>s+c.scores[j],0)/scores.length):null};
 });
 return {schema:'phase5-rail-four-condition-v1',settings,seeds,rows,summaries,audits,groups};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)console.log(JSON.stringify(runRailFourCondition(),null,2));
