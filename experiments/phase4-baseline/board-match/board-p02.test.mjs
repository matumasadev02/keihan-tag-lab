import assert from 'node:assert/strict';
import {loadBoardInput} from '../../../engine/phase4-baseline/board-input.mjs';
import {createBoardMatch} from '../../../engine/phase4-baseline/board-match.mjs';
import {clock,competitionStations,scheduleOptions,starts,facilities} from './run.mjs';

const board=loadBoardInput({scheduleOptions,competitionStations});
const policies={runner:'P02',hunter:'P02'};
const settings={board,clock,starts,facilities,K:8,Q:16,policyByRole:policies};
const run=createBoardMatch(settings);

const normal=run({teamCount:3,seed:42,encounter:'denied'});
assert.equal(normal.manifest.version,'phase4-board-p02-v1');
assert.deepEqual(normal.manifest.policyByRole,policies);
assert.equal(normal.result.kind,'normal');
assert.deepEqual(normal.result.innings.map(inning=>inning.reason),['cap','cap','cap']);
assert.deepEqual(normal.result.boardInnings.map(inning=>inning.start),[300,2450,4600]);
assert.ok(normal.result.boardInnings.slice(1).some(inning=>
  inning.events.some(event=>event.kind==='action'&&event.position.mode==='on-train')));
assert.deepEqual(run({teamCount:3,seed:42,encounter:'denied'}),normal);

const check={teamCount:2,seed:42,encounter:'denied',safetyAt:600};
const mix={runner:'P02',hunter:'P01'};
const before=createBoardMatch({...settings,policyByRole:mix})(check);
const after=createBoardMatch({...settings,policyByRole:mix,starts:{...starts,hunters:['jr_osaka','jr_kyoto']}})(check);
function runnerActions(output){
  const inning=output.result.boardInnings[0];
  return inning.events.filter(event=>event.team===inning.runner&&event.kind==='action');
}
assert.equal(before.result.winner,null);
assert.deepEqual(before.manifest.policyByRole,mix);
assert.ok(runnerActions(before).length>1);
assert.deepEqual(runnerActions(before),runnerActions(after));
assert.throws(()=>createBoardMatch({...settings,policyByRole:{runner:'P04',hunter:'P02'}}),TypeError);
// Missing the only departure removes access to two stations. P02 should
// choose the train even for a seed where random P01 waits.
const [from,to,walkTo]=[starts.runner,...starts.hunters];
const branchBoard={...board,input:{...board.input,trips:[{tripId:'only',serviceId:'only',stops:[
  {stationId:from,platformId:'p',arrival:clock.h0,departure:clock.h0,canBoard:true,canAlight:false},
  {stationId:to,platformId:'p',arrival:clock.h0+20,departure:clock.h0+20,canBoard:false,canAlight:true}
]}],walks:[{linkId:'onward',fromStationId:to,toStationId:walkTo,duration:10}]}};
const branchSettings={...settings,board:branchBoard};
const branchScenario={teamCount:2,seed:1024,encounter:'denied',safetyAt:1};
const random=createBoardMatch({...branchSettings,policyByRole:{runner:'P01',hunter:'P01'}})(branchScenario);
const greedy=createBoardMatch({...branchSettings,policyByRole:mix})(branchScenario);
assert.equal(runnerActions(random)[0].position.mode,'waiting');
assert.equal(runnerActions(greedy)[0].position.mode,'on-train');
console.log('59-station P02 replay, absolute clock and hidden opponent isolation checks passed');
