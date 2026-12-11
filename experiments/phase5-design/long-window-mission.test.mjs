import assert from 'node:assert/strict';
import {createBoardMatch} from '../../engine/phase4-baseline/board-match.mjs';
import {railSettings} from './rail-four-condition.mjs';
import {first59Settings} from './first-59-integrated.mjs';
import {proposeVerifiedVisit} from '../phase5-missions/verified-m2-pipeline.mjs';
const base=railSettings(),stations=[...base.board.input.stations,...Array.from({length:55},(_,i)=>'extra-'+i)];
const summaries=[];
for(const window of [60,300,600]){
 const T=800,clock={deadline:2000,h0:2,T,W:2,V:1,waitSeconds:60},starts=[2,807],travel=Math.floor(window/2);
 const trips=starts.map((t,i)=>({tripId:'visit-'+i,serviceId:'visit',stops:[
   {stationId:'a',arrival:t+1,departure:t+1,canBoard:true,canAlight:false,platformId:'p'},
   {stationId:'b',arrival:t+1+travel,departure:t+1+travel,canBoard:false,canAlight:true,platformId:'p'}
 ]}));
 const board={...base.board,input:{...base.board.input,horizon:2000,stations,walks:[],trips},competitionStations:stations};
 const settings={...base,board,clock,starts:{runner:'a',hunters:['c','d']},regionConfig:{...base.regionConfig,regions:{west:['a','b'],east:['c','d'],unused:stations.slice(4)},publicationOffsets:[1,window+2],observationDelaySeconds:0},
 researchLoop:{...base.researchLoop,eventMode:true,longVisitMode:true,optimizeVisits:true,maxStations:59,missionMode:'M2a',hunterMode:'baseline',runnerMode:'lookahead',initialStations:['a'],fixedStation:'b',issueOffset:1,deadlineOffset:1+window,noticeOffset:window+2,templates:[{id:'move',kind:'visit-any',stationIds:['b']}]}};
 const scenario={teamCount:2,seed:100049,encounter:'denied'},r=createBoardMatch(settings)(scenario).result;
 assert.equal(r.kind,'normal');
 assert.equal(r.innings.length,2);
 for(const [idx,i] of r.innings.entries()){
   assert.equal(i.main[0]?.result?.status,'achieved');
   assert.ok(i.main[0].result.t>i.main[0].start&&i.main[0].result.t<i.main[0].deadline);
   assert.ok(r.boardInnings[idx].events.some(e=>e.kind==='action'&&e.team===i.runner&&e.position.mode==='on-train'));
   assert.equal(r.boardInnings[idx].researchProposalTrace.diagnostics.scored[0].scores[2],1000);
 }
 const rejected=createBoardMatch({...settings,researchLoop:{...settings.researchLoop,maxMetricNodes:1}})(scenario).result;
 assert.ok(rejected.boardInnings.every(i=>i.researchProposalTrace.proposal===null&&i.researchProposalTrace.internalStatus==='budget-exhausted'));
 assert.throws(()=>createBoardMatch({...settings,researchLoop:{...settings.researchLoop,longVisitMode:false}}),TypeError);
 summaries.push({window,issued:2,achieved:2,travel,metricNodes:r.boardInnings.map(i=>i.researchProposalTrace.diagnostics.metricNodes)});
}
const {base:real,researchLoop:cfg,p}=first59Settings();
const r=createBoardMatch({...real,regionConfig:{...real.regionConfig,publicationOffsets:[1,60,900,1200,1740],observationDelaySeconds:0},researchLoop:{...cfg,missionMode:'fixed',issueOffset:1,deadlineOffset:31,noticeOffset:60}})(p.scenario).result;
const realRows=[];
for(const i of r.boardInnings)for(const window of [60,300,600]){
 const at=i.start+1;
 const result=proposeVerifiedVisit({board:real.board,start:i.start,at,deadline:at+window,cap:i.start+real.clock.T,slot:0,seed:42,method:'M2a',weights:cfg.weights,targetDifficulty:500,initialStations:cfg.initialStations,inningId:i.inning,runner:i.runner,regions:real.regionConfig.regions,frames:i.regionNotices.filter(f=>f.slot<=at).map(frame=>({inningId:i.inning,frame})),pois:[],templates:cfg.templates.filter(t=>!t.stationIds.includes(real.starts.runner)),strictInterior:true,eventMode:true,longVisitMode:true,optimize:true,maxStations:59,waitSeconds:real.clock.waitSeconds,includeDiagnostics:true});
 realRows.push({inning:i.inning,window,status:result.internalStatus,proposal:result.publicOutput.proposal,diagnostics:result.diagnostics});
}
console.log('LONG_WINDOW_MISSION '+JSON.stringify({synthetic:summaries,real:realRows}));

// Expand the catalogue to every non-start station, using only the published
// region history and timetable, not any actual movement or visit evidence.
const expanded=[];
for(const i of r.boardInnings)for(const window of [60,300,600]){
 const at=i.start+1,templates=real.board.input.stations.filter(s=>s!==real.starts.runner).map(s=>({id:'visit-'+s,kind:'visit-any',stationIds:[s]}));
 const result=proposeVerifiedVisit({board:real.board,start:i.start,at,deadline:at+window,cap:i.start+real.clock.T,slot:0,seed:42,method:'M2a',weights:cfg.weights,targetDifficulty:500,initialStations:cfg.initialStations,inningId:i.inning,runner:i.runner,regions:real.regionConfig.regions,frames:i.regionNotices.filter(f=>f.slot<=at).map(frame=>({inningId:i.inning,frame})),pois:[],templates,strictInterior:true,eventMode:true,longVisitMode:true,optimize:true,maxStations:59,waitSeconds:real.clock.waitSeconds,includeDiagnostics:true,maxTotalNodes:10000,maxTotalSets:10000,maxMetricNodes:10000});
 expanded.push({inning:i.inning,window,status:result.internalStatus,proposal:result.publicOutput.proposal,diagnostics:result.diagnostics});
}
console.log('LONG_WINDOW_EXPANDED '+JSON.stringify(expanded));

assert.ok(expanded.filter(x=>x.window===600).every(x=>x.status==='proposed'));
const movingTargets=['hk_takatsukishi','jr_ibaraki'];
const movingSettings={...real,regionConfig:{...real.regionConfig,publicationOffsets:[1,60,900,1200,1740],observationDelaySeconds:0},
 researchLoop:{...cfg,longVisitMode:true,optimizeVisits:true,missionMode:'M2a',hunterMode:'baseline',runnerMode:'lookahead',issueOffset:1,deadlineOffset:601,noticeOffset:900,
 templates:movingTargets.map(s=>({id:'visit-'+s,kind:'visit-any',stationIds:[s]}))}};
const moving=createBoardMatch(movingSettings)(p.scenario).result;
assert.equal(moving.kind,'normal');
const movingRows=moving.innings.map((i,idx)=>({inning:i.inning,status:moving.boardInnings[idx].researchProposalTrace?.internalStatus,
 stationIds:moving.boardInnings[idx].researchProposalTrace?.proposal?.stationIds,
 result:i.main[0]?.result??null,movement:moving.boardInnings[idx].events.filter(e=>e.kind==='action'&&e.team===i.runner&&['walking','on-train'].includes(e.position.mode)&&e.at<moving.boardInnings[idx].start+601).length}));
assert.ok(movingRows.some(x=>x.status==='proposed'&&x.result?.status==='achieved'&&x.movement>0));
assert.ok(movingRows.filter(x=>x.status==='proposed').every(x=>x.stationIds.every(s=>s!==real.starts.runner)));
console.log('LONG_WINDOW_REAL_MATCH '+JSON.stringify(movingRows));
