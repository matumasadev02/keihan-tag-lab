import assert from 'node:assert/strict';
import {buildLateCatalogue} from '../phase5-missions/late-catalogue.mjs';
import {convertRegionHistory} from '../phase5-missions/public-region-history.mjs';
import {proposeVerifiedVisit} from '../phase5-missions/verified-m2-pipeline.mjs';
import {createBoardMatch} from '../../engine/phase4-baseline/board-match.mjs';
import {profiles,settingsFor} from './long-balance.mjs';
const stations=['a','b','c','d'];
const board={kind:'synthetic-board-input',input:{horizon:100,stations,trips:[],walks:[],buffers:{initial:0,walk:1,samePlatform:1,differentPlatform:1}},competitionStations:stations};
const fixture={board,at:1,start:0,cap:100,deadline:61,initialStations:['a','b'],history:[],waitSeconds:10,maxStations:4};
const positive=buildLateCatalogue(fixture);
assert.equal(positive.kind,'complete');assert.deepEqual(positive.templates,[{id:'visit-a+b',kind:'visit-any',stationIds:['a','b']}]);
assert.equal(buildLateCatalogue({...fixture,maxMetricNodes:1}).kind,'budget-exhausted');
const proposed=proposeVerifiedVisit({...fixture,slot:0,seed:42,method:'M2a',weights:[1,1,1],targetDifficulty:500,inningId:'i1',runner:'A',regions:{all:stations},frames:[],pois:[],templates:positive.templates,strictInterior:true,eventMode:true,longVisitMode:true,optimize:true});
assert.equal(proposed.internalStatus,'proposed');
const settings=settingsFor(profiles.find(p=>p.id==='later'),'lookahead',2);
const cfg=settings.researchLoop,real=settings.board,rows=[];
for(const seed of [100058,100059]){
 const result=createBoardMatch(settings)({teamCount:2,seed,encounter:'verified'}).result;
 for(const i of result.boardInnings)for(const offset of [600,900,1100]){
   const at=i.start+offset;
   if(i.events.at(-1).at<=at){rows.push({seed,inning:i.inning,offset,status:'not-reached'});continue;}
   const frames=i.regionNotices.filter(f=>f.slot<=at).map(frame=>({inningId:i.inning,frame}));
   const common={board:real,at,start:i.start,cap:i.start+settings.clock.T,deadline:at+600,initialStations:cfg.initialStations,waitSeconds:settings.clock.waitSeconds,maxStations:59};
   const history=convertRegionHistory({inningId:i.inning,runner:i.runner,at,start:i.start,absolute:true,stations:real.input.stations,regions:settings.regionConfig.regions,frames,maxStations:59});
   const c=buildLateCatalogue({...common,history,maxMetricNodes:50000});
   const input={...common,slot:0,seed:42,method:'M2a',weights:cfg.weights,targetDifficulty:500,inningId:i.inning,runner:i.runner,regions:settings.regionConfig.regions,frames,pois:[],strictInterior:true,eventMode:true,longVisitMode:true,optimize:true,includeDiagnostics:true,maxMetricNodes:50000,maxTotalNodes:10000,maxTotalSets:10000};
   const baseline=proposeVerifiedVisit({...input,templates:cfg.templates});
   const expanded=c.kind==='complete'&&c.templates.length?proposeVerifiedVisit({...input,templates:c.templates}):null;
   rows.push({seed,inning:i.inning,offset,catalogue:c,baseline:baseline.internalStatus,expanded:expanded?.internalStatus??null,proposal:expanded?.publicOutput.proposal??null,diagnostics:expanded?.diagnostics??null});
 }
}
console.log('LATE_CATALOGUE '+JSON.stringify({positive,rows}));
