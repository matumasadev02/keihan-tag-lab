import assert from 'node:assert/strict';
import {createBoardMatch} from '../../engine/phase4-baseline/board-match.mjs';
import {first59Settings} from './first-59-integrated.mjs';
import {proposeVerifiedVisit} from '../phase5-missions/verified-m2-pipeline.mjs';
const {p,base,researchLoop:cfg}=first59Settings();
const stations=base.board.input.stations,runnerStation=base.starts.runner;
const times=[1,60,1680],windows=[10,30];
const catalogue=[
 {id:'start-only',templates:[{id:'start',kind:'visit-any',stationIds:[runnerStation]}]},
 {id:'original',templates:cfg.templates},
 {id:'start-plus-other',templates:stations.filter(s=>s!==runnerStation).slice(0,9).map((s,i)=>({id:'pair-'+i,kind:'visit-any',stationIds:[runnerStation,s]}))}
];
// Fix a common baseline history, never use private events for generation.
const control=createBoardMatch({...base,regionConfig:{...base.regionConfig,publicationOffsets:[1,60,1680,1740],observationDelaySeconds:0},researchLoop:{...cfg,missionMode:'fixed',hunterMode:'baseline',runnerMode:'baseline'}});
const fixed=control(p.scenario).result;
assert.equal(fixed.kind,'normal');
const sweep=[];
for(const i of fixed.boardInnings)for(const offset of times)for(const window of windows)for(const cat of catalogue){
 const at=i.start+offset;
 const q={board:base.board,start:i.start,at,deadline:at+window,cap:i.start+base.clock.T,slot:0,seed:42,method:'M2a',weights:cfg.weights,targetDifficulty:500,initialStations:cfg.initialStations,
 inningId:i.inning,runner:i.runner,regions:base.regionConfig.regions,frames:i.regionNotices.filter(f=>f.slot<=at).map(frame=>({inningId:i.inning,frame})),pois:[],templates:cat.templates,strictInterior:true,eventMode:true,optimize:true,
 maxStations:59,waitSeconds:base.clock.waitSeconds,maxStates:10000,maxSets:10000,maxTotalNodes:10000,maxTotalSets:10000,includeDiagnostics:true};
 const r=proposeVerifiedVisit(q);
 sweep.push({inning:i.inning,offset,window,catalogue:cat.id,status:r.internalStatus,rootCount:r.diagnostics?.rootCount??null,nodes:r.diagnostics?.totalNodes??null,proposal:r.publicOutput.proposal?.templateId??null});
}
assert.equal(sweep.length,36);
const runs=[];
for(const placement of ['original','same-start'])for(const observe of ['coarse','single-station']){
 const regions=observe==='coarse'?base.regionConfig.regions:Object.fromEntries(stations.map((s,i)=>['r'+i,[s]]));
 const settings={...base,starts:placement==='original'?base.starts:{...base.starts,hunters:[runnerStation,base.starts.hunters[1]]},
 regionConfig:{...base.regionConfig,regions,publicationOffsets:[1,60,300,600,900,1200,1500,1680,1740],observationDelaySeconds:0},
 researchLoop:{...cfg,issueOffset:1,deadlineOffset:31,noticeOffset:60,templates:catalogue[0].templates,optimizeVisits:true}};
 const result=createBoardMatch(settings)(p.scenario).result;
 assert.equal(result.kind,'normal');
 const issued=result.innings.reduce((n,i)=>n+i.main.length,0),achieved=result.innings.reduce((n,i)=>n+i.main.filter(m=>m.result?.status==='achieved').length,0);
 const selected=result.boardInnings.flatMap(i=>i.researchActions).filter(a=>a.reason==='belief-station-presence').length;
 runs.push({placement,observe,issued,achieved,selected,statuses:result.boardInnings.map(i=>i.researchProposalTrace?.internalStatus)});
}
assert.ok(runs.some(x=>x.issued>0&&x.achieved>0));
assert.ok(runs.some(x=>x.selected>0));
console.log('ACTIVATION_59 '+JSON.stringify({sweep,runs}));
