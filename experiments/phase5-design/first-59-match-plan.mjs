import {loadBoardInput} from '../../engine/phase4-baseline/board-input.mjs';
import {createBoardMatch} from '../../engine/phase4-baseline/board-match.mjs';
import {scheduleOptions,competitionStations,clock,starts,facilities,syntheticRegionConfig} from '../phase4-baseline/board-match/run.mjs';
import {pathToFileURL} from 'node:url';
// Preregistered development fixture only. No real timetable or expanded rules.
export function prepareFirst59Match(){
 const board=loadBoardInput({scheduleOptions,competitionStations});
 if(board.input.stations.length!==59||board.competitionStations.length!==59)throw new Error('59 station scope');
 const base={board,clock,starts,facilities,K:8,Q:16,policyByRole:{runner:'P04',hunter:'P02'},regionConfig:syntheticRegionConfig,
   mainMission:{stationId:starts.runner,sampleOffset:30,deadlineOffset:60}};
 const baseline=createBoardMatch(base);
 const scenario={teamCount:2,seed:100044,encounter:'denied'};
 const research={maxStations:59,maxStates:10000,maxSets:10000,maxMetricQueries:10000,issueOffset:1680,deadlineOffset:1710,noticeOffset:1740,
   initialStations:[starts.runner],weights:[1,1,1],targetDifficulty:500,missionMode:'M2a',hunterMode:'belief',runnerMode:'lookahead',
   templates:[{id:'takatsuki',kind:'visit-any',stationIds:['jr_takatsuki']},{id:'kyoto',kind:'visit-any',stationIds:['jr_kyoto']},{id:'osaka',kind:'visit-any',stationIds:['jr_osaka']},
     {id:'choice',kind:'visit-any',stationIds:['jr_takatsuki','jr_kyoto']}],allowThreeTeams:false};
 if(!research.initialStations.every(x=>board.competitionStations.includes(x))||!research.templates.every(t=>t.stationIds.every(x=>board.competitionStations.includes(x))))throw new Error('candidate scope');
 // Current loop rejects long research innings. Record, do not bypass that gate.
 const gates=['review and merge scaled M2 and event belief','connect event belief to feasibility and M2','align long-clock scheduler and policy clocks','bound cumulative mission work and no-proposal fallback','verify evidence and score regressions','define authorized hunter observations before avoidance'];
 return {base,baseline,scenario,research,gates};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const {base,baseline,scenario,research,gates}=prepareFirst59Match();
 const report={schema:'phase5-first-59-plan-v1',stations:base.board.input.stations.length,sourceHashes:base.board.sourceHashes,clock:base.clock,scenario,research,gates};
 if(process.argv.includes('--baseline'))report.baseline=baseline(scenario);
 console.log(JSON.stringify(report,null,2));
}
