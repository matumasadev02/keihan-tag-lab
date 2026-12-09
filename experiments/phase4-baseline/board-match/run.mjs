import {pathToFileURL} from 'node:url';
import {loadGraph} from '../../../scripts/validate-graph.mjs';
import {loadBoardInput} from '../../../engine/phase4-baseline/board-input.mjs';
import {createBoardMatch} from '../../../engine/phase4-baseline/board-match.mjs';

// Synthetic research inputs, in seconds from the common timetable origin.
export const scheduleOptions={
  horizon:23400,firstDeparture:0,lastDeparture:23400,dwellSeconds:20,seed:20261202,
  buffers:{initial:0,walk:120,samePlatform:60,differentPlatform:180}
};
export const competitionStations=loadGraph().stations.map(s=>s.id);
export const clock={deadline:6460,h0:300,T:1800,W:30,V:20,waitSeconds:60};
export const starts={runner:'jr_takatsuki',hunters:['jr_kyoto','jr_osaka']};
export const facilities=['jr_takatsuki','jr_kyoto','jr_osaka'];

export function createDefaultBoardMatch({policyByRole,mainMission}={}){
  const board=loadBoardInput({scheduleOptions,competitionStations});
  return createBoardMatch({board,clock,starts,facilities,K:8,Q:16,policyByRole,mainMission});
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [teams='2',seed='42',encounter='denied',runner='P01',hunter='P01',...extra]=process.argv.slice(2);
  if(extra.length||!['2','3'].includes(teams)||!/^\d+$/.test(seed))
    throw new TypeError('usage: node run.mjs [2|3] [seed] [verified|denied|unknown] [runner P01|P02|P04] [hunter P01|P02]');
  const mainMission=runner==='P04'?{stationId:starts.runner,sampleOffset:30,deadlineOffset:60}:null;
  const run=createDefaultBoardMatch({policyByRole:{runner,hunter},mainMission});
  console.log(JSON.stringify(run({teamCount:Number(teams),seed:Number(seed),encounter})));
}
