import assert from 'node:assert/strict';
import config from '../../base-mobility-candidates.json' with {type:'json'};
import {loadBoardInput} from '../../../engine/phase4-baseline/board-input.mjs';
import {createBoardActions} from '../../../engine/phase4-baseline/board-actions.mjs';
import {createBoardMatch} from '../../../engine/phase4-baseline/board-match.mjs';
import {competitionStations,starts,clock,scheduleOptions} from './run.mjs';
import {addWalkYCandidate} from './walk-y-input.mjs';

const candidate=config.walkCandidates.find(x=>x.id==='Y');
assert.ok(candidate);
const walks=[
 {linkId:JSON.stringify(['walk',candidate.fromStationId,candidate.toStationId]),fromStationId:candidate.fromStationId,toStationId:candidate.toStationId,duration:600},
 {linkId:JSON.stringify(['walk',candidate.toStationId,candidate.fromStationId]),fromStationId:candidate.toStationId,toStationId:candidate.fromStationId,duration:600}
];
const baseBoard=loadBoardInput({scheduleOptions,competitionStations});
const {board,walks:compiledWalks}=addWalkYCandidate(baseBoard,candidate);
assert.deepEqual(compiledWalks,walks);
const baselineActions=createBoardActions(baseBoard);
for(const [from,to] of [[candidate.fromStationId,candidate.toStationId],[candidate.toStationId,candidate.fromStationId]]){
 const options=baselineActions.candidates({position:{mode:'station',stationId:from,readyAt:300},context:{kind:'initial',arrivedAt:300},at:300,start:300,cap:2100,waitSeconds:60});
 assert.ok(!options.some(o=>o.stationId===to&&o.plan[0]?.kind==='walk'));
}
const actions=createBoardActions(board);
for(const [from,to,link] of [[candidate.fromStationId,candidate.toStationId,walks[0]],[candidate.toStationId,candidate.fromStationId,walks[1]]]){
 const options=actions.candidates({position:{mode:'station',stationId:from,readyAt:300},context:{kind:'initial',arrivedAt:300},at:300,start:300,cap:2100,waitSeconds:60});
 assert.ok(options.some(o=>o.stationId===to&&o.plan[0]?.kind==='walk'&&o.plan[0].linkId===link.linkId));
}
const startsNear={runner:candidate.fromStationId,hunters:starts.hunters};
const run=createBoardMatch({board,clock,starts:startsNear,facilities:[],K:8,Q:16,policyByRole:{runner:'P01',hunter:'P01'}});
const result=run({teamCount:2,seed:1024,encounter:'denied',safetyAt:601});
const events=result.result.boardInnings[0].events;
assert.ok(events.some(e=>e.team==='A'&&e.at===300&&e.position?.mode==='walking'&&e.position.linkId===walks[0].linkId&&e.position.arrivalAt===900));
assert.ok(events.some(e=>e.team==='A'&&e.at===900&&e.kind==='complete'&&e.mode==='walking'&&e.position?.stationId===candidate.toStationId));
console.log('Y directed links are offered and the fixed coverage scenario completes the walk');
