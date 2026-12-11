import {createBoardMatch} from '../../engine/phase4-baseline/board-match.mjs';
import {matchMetricRow} from './expanded-visit-report.mjs';
import {pairedSummary} from './paired-summary.mjs';
import {convertRegionHistory} from '../phase5-missions/public-region-history.mjs';
import {enumeratePublicRoots} from '../phase5-missions/public-history-roots.mjs';
import {pathToFileURL} from 'node:url';
export function runFourStationControl(){
 const stations=['a','b','c','d'],regions={west:['a','b'],east:['c','d']};
 const board={kind:'synthetic-board-input',input:{horizon:40,stations,trips:[],walks:[{linkId:'ab',fromStationId:'a',toStationId:'b',duration:2},{linkId:'ba',fromStationId:'b',toStationId:'a',duration:2}],buffers:{initial:0,walk:2,samePlatform:1,differentPlatform:4}},competitionStations:stations,realTimetableVerified:false};
 const settings={board,clock:{deadline:40,h0:2,T:12,W:2,V:1,waitSeconds:1},starts:{runner:'a',hunters:['c','d']},facilities:[],K:8,Q:16,
   mainMission:{stationId:'b',sampleOffset:2,deadlineOffset:5},regionConfig:{regions,publicationOffsets:[3,6],observationDelaySeconds:0,maxAgeSeconds:2}};
 const runs=['P02','P04'].map(runner=>createBoardMatch({...settings,policyByRole:{runner,hunter:'P01'}}));
 const pairs=[],control=[],treatment=[];
 for(const seed of [100020,100021,100022,100023]){
   const scenario={teamCount:2,seed,encounter:'denied'},key=JSON.stringify(scenario);
   const sides=runs.map(run=>{
     const match=run(scenario),result=match.result;
     const metric=result.kind==='normal'&&!result.timeline.some(e=>e.kind==='settlement'&&e.status==='exception')?
       result.innings.reduce((s,i)=>s+i.main.filter(m=>m.result?.status==='achieved').length,0):null;
     const row=matchMetricRow({key,result,value:metric});
     // Read only authorized public frame fields from each completed inning.
     // No rail trips: relative clock for the fixture preserves walk legality.
     const audits=(result.boardInnings??[]).map(i=>{
       const frames=(i.regionNotices??[]).map(frame=>({inningId:i.inning,frame}));
       const at=i.start+6;
       const history=convertRegionHistory({inningId:i.inning,runner:i.runner,start:i.start,at,stations,regions,frames});
       const replay=enumeratePublicRoots({board,at:6,cap:12,initialStations:['a'],history});
       return {inning:i.inning,history,kind:replay.kind};
     });
     return {row,audits,match};
   });
   control.push(sides[0].row);treatment.push(sides[1].row);pairs.push({key,sides});
 }
 return {schema:'phase5-four-station-control-v1',settings,pairs,summary:pairedSummary(control,treatment)};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)console.log(JSON.stringify(runFourStationControl(),null,2));
