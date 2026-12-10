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
// Explicit synthetic partition for comparative experiments only: sorted station IDs split in half.
const sortedStationIds=[...competitionStations].sort();
export const syntheticRegionConfig={
  regions:{'group-a':sortedStationIds.slice(0,30),'group-b':sortedStationIds.slice(30)},
  publicationOffsets:[1680,1740],observationDelaySeconds:30,maxAgeSeconds:300,
  missingOffsets:[],unverifiedOffsets:[]
};

export function createDefaultBoardMatch({policyByRole,mainMission,regionConfig,eligibleStations=competitionStations,extraWalks=[],starts:matchStarts=starts,facilities:matchFacilities=facilities}={}){
  const board=loadBoardInput({scheduleOptions,competitionStations:eligibleStations});
  if(!Array.isArray(extraWalks))throw new TypeError('extra walks');
  board.input.walks.push(...structuredClone(extraWalks));
  board.input.walks.sort((a,b)=>a.fromStationId.localeCompare(b.fromStationId)||a.toStationId.localeCompare(b.toStationId)||a.linkId.localeCompare(b.linkId));
  board.manifest.walkCount=board.input.walks.length;
  return createBoardMatch({board,clock,starts:matchStarts,facilities:matchFacilities,K:8,Q:16,policyByRole,mainMission,regionConfig});
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [teams='2',seed='42',encounter='denied',runner='P01',hunter='P01',regions,...extra]=process.argv.slice(2);
  if(extra.length||!['2','3'].includes(teams)||!/^\d+$/.test(seed)||
    (regions!==undefined&&regions!=='synthetic-regions-v1')||((runner==='P03'||hunter==='P03')&&regions!=='synthetic-regions-v1'))
    throw new TypeError('usage: node run.mjs [2|3] [seed] [verified|denied|unknown] [runner P01|P02|P04] [hunter P01|P02|P03] [synthetic-regions-v1]');
  const mainMission=runner==='P04'?{stationId:starts.runner,sampleOffset:30,deadlineOffset:60}:null;
  const run=createDefaultBoardMatch({policyByRole:{runner,hunter},mainMission,
    ...(regions?{regionConfig:syntheticRegionConfig}:{})});
  console.log(JSON.stringify(run({teamCount:Number(teams),seed:Number(seed),encounter})));
}
