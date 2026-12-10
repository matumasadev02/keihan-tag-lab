import assert from 'node:assert/strict';
import {loadBoardInput} from '../../../engine/phase4-baseline/board-input.mjs';
import {createBoardMatch} from '../../../engine/phase4-baseline/board-match.mjs';
import {clock,competitionStations,scheduleOptions,starts,facilities} from './run.mjs';

const board=loadBoardInput({scheduleOptions,competitionStations});
const [from,to]=[starts.runner,starts.hunters[0]];
const inningStarts=[300,2450,4600];
const trips=inningStarts.map(start=>({tripId:'visit-'+start,serviceId:'visit',stops:[
  {stationId:from,platformId:'p',arrival:start,departure:start,canBoard:true,canAlight:false},
  {stationId:to,platformId:'p',arrival:start+20,departure:start+20,canBoard:false,canAlight:true}
]}));
const settings={board:{...board,input:{...board.input,trips,walks:[]}},clock,starts,facilities,K:8,Q:16,
  policyByRole:{runner:'P04',hunter:'P01'},mainMission:{stationId:to,sampleOffset:20,deadlineOffset:30}};
const run=createBoardMatch(settings);

for(const teamCount of [2,3]){
  const scenario={teamCount,seed:42,encounter:'denied'};
  const achieved=run(scenario);
  assert.equal(achieved.manifest.policy,'P04');
  assert.deepEqual(achieved.manifest.mainMission,settings.mainMission);
  assert.equal(achieved.result.kind,'normal');
  assert.deepEqual(achieved.result.boardInnings.map(inning=>inning.start),inningStarts.slice(0,teamCount));
  for(const [index,inning] of achieved.result.innings.entries()){
    const start=inningStarts[index],mission=inning.main[0];
    assert.equal(mission.start,start);
    assert.equal(mission.deadline,start+30);
    assert.equal(mission.result.status,'achieved');
    assert.equal(mission.result.t,start+20);
    const events=achieved.result.boardInnings[index].events;
    assert.ok(events.some(event=>event.team===inning.runner&&event.kind==='complete'&&
      event.at===start+20&&event.position.stationId===to));
    assert.deepEqual(inning.notices??[],[]);
  }
  assert.deepEqual(run(scenario),achieved);
  const unverified=run({...scenario,visitVerified:false});
  assert.ok(unverified.result.innings.every(inning=>inning.main[0].result.status==='failed'));
  assert.deepEqual(unverified.result.boardInnings,achieved.result.boardInnings);
  const stopped=run({...scenario,safetyAt:20});
  assert.equal(stopped.result.kind,'review-required');
  assert.equal(stopped.result.innings.length,0);
  assert.deepEqual(stopped.result.boardInnings[0].events.at(-1),{at:320,kind:'safety'});
}

// A planned destination is not evidence while the runner is aboard.
const early=createBoardMatch({...settings,policyByRole:{runner:'P01',hunter:'P01'},
  mainMission:{...settings.mainMission,sampleOffset:10}})({teamCount:2,seed:0,encounter:'denied'});
assert.equal(early.result.boardInnings[0].events.find(event=>event.kind==='action'&&event.team==='A').position.mode,'on-train');
assert.equal(early.result.innings[0].main[0].result.status,'failed');

// A capture at the same tick rules out the achievement at that tick.
const captured=run({teamCount:2,seed:42,encounter:'verified'});
assert.equal(captured.result.innings[0].terminal,320);
assert.equal(captured.result.innings[0].reason,'capture');
assert.notEqual(captured.result.innings[0].main[0].result.status,'achieved');

assert.throws(()=>createBoardMatch({...settings,mainMission:{...settings.mainMission,sampleOffset:30}}),TypeError);
assert.throws(()=>createBoardMatch({...settings,mainMission:{...settings.mainMission,stationId:'missing'}}),TypeError);
console.log('59-station P04 main visit timing, evidence and precedence checks passed');
