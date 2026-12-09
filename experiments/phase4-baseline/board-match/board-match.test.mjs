import assert from 'node:assert/strict';
import {loadBoardInput} from '../../../engine/phase4-baseline/board-input.mjs';
import {createBoardMatch} from '../../../engine/phase4-baseline/board-match.mjs';
import {clock,competitionStations,scheduleOptions,starts,facilities} from './run.mjs';

const board=loadBoardInput({scheduleOptions,competitionStations});
const settings={board,clock,starts,facilities,K:8,Q:16};
const run=createBoardMatch(settings);
const sharedStart={runner:starts.runner,hunters:[starts.runner,starts.runner]};
const runEncounter=createBoardMatch({...settings,starts:sharedStart});
const trips=new Map(board.input.trips.map(trip=>[trip.tripId,trip]));

for(const teamCount of [2,3]){
  const options={teamCount,seed:42};
  const cap=run({...options,encounter:'denied'});
  assert.deepEqual(cap,run({...options,encounter:'denied'}));
  assert.deepEqual(JSON.parse(JSON.stringify(cap)),cap);
  assert.equal(cap.manifest.stationCount,59);
  assert.equal(cap.manifest.realTimetableVerified,false);
  assert.equal(cap.result.kind,'normal');
  assert.deepEqual(cap.result.innings.map(i=>i.reason),Array(teamCount).fill('cap'));
  assert.deepEqual(cap.result.innings.map(i=>i.L),Array(teamCount).fill(clock.T));
  const teams=['A','B','C'].slice(0,teamCount);
  assert.deepEqual(cap.result.innings.map(i=>i.runner).sort(),teams);
  if(teamCount===2)assert.equal(cap.result.winner,'tie');
  else assert.deepEqual(cap.result.rankGroups,[teams]);

  const boardInnings=cap.result.boardInnings;
  assert.deepEqual(boardInnings.map(i=>i.start),[300,2450,4600].slice(0,teamCount));
  for(const inning of boardInnings){
    assert.deepEqual(inning.events.at(-1),{kind:'cap',at:inning.start+clock.T});
    for(const [index,event] of inning.events.entries()){
      assert.ok(event.at>=(inning.events[index-1]?.at??inning.start));
      if(event.kind!=='action'||event.position.mode!=='on-train')continue;
      const [,tripId,fromIndex]=JSON.parse(event.actionId);
      const trip=trips.get(tripId);
      assert.equal(event.at,trip.stops[fromIndex].departure);
      assert.equal(event.position.arrivalAt,trip.stops[fromIndex+1].arrival);
    }
  }
  const laterEvents=boardInnings.slice(1).flatMap(i=>i.events);
  assert.ok(laterEvents.some(e=>e.kind==='action'&&e.position.mode==='on-train'));
  if(teamCount===3)assert.ok(laterEvents.some(e=>e.mode==='rail-continue'&&e.position.mode==='on-train'));
  assert.ok(laterEvents.some(e=>e.mode==='on-train'&&e.position.mode==='station'));
  assert.ok(laterEvents.some(e=>e.mode==='walking'&&e.position.mode==='station'));

  const capture=runEncounter({...options,encounter:'verified'}).result;
  assert.equal(capture.kind,'normal');
  assert.equal(capture.now,cap.result.now);
  assert.equal(capture.innings.length,teamCount);
  for(const inning of capture.innings){
    assert.equal(inning.reason,'capture');
    assert.equal(inning.L,0);
    if(teamCount===3)assert.deepEqual(Object.values(inning.allocation).sort(),['0','28800','28800']);
  }
  for(const inning of capture.boardInnings){
    assert.equal(inning.records.length,teamCount-1);
    assert.ok(inning.records.every(r=>r.occurredAt===inning.start&&r.receivedAt===inning.start+1));
    assert.deepEqual(inning.events.at(-1),{kind:'capture-receipt',at:inning.start+1});
  }
  const held=runEncounter({...options,encounter:'unknown'}).result;
  assert.equal(held.kind,'review-required');
  assert.equal(held.innings.length,0);
  assert.equal(teamCount===2?held.winner:held.rankGroups,null);
  const stopped=runEncounter({...options,encounter:'verified',safetyAt:1}).result;
  assert.equal(stopped.kind,'review-required');
  assert.equal(stopped.innings.length,0);
  assert.equal(teamCount===2?stopped.winner:stopped.rankGroups,null);
  assert.deepEqual(stopped.boardInnings[0].events.at(-1),{kind:'safety',at:301});
  const readiness=Array(teamCount).fill(true);
  readiness[1]=false;
  const blocked=run({...options,encounter:'denied',readiness}).result;
  assert.equal(blocked.kind,'blocked');
  assert.equal(blocked.boardInnings.length,1);
  assert.equal(teamCount===2?blocked.winner:blocked.rankGroups,null);
}

// Even colocated teams need the separate synthetic facility input.
const withoutFacility=createBoardMatch({...settings,starts:sharedStart,facilities:[]});
const noWitness=withoutFacility({teamCount:2,seed:42,encounter:'verified'}).result;
assert.ok(noWitness.innings.every(i=>i.reason==='cap'));
assert.ok(noWitness.boardInnings.every(i=>i.records.length===0));

// A restricted competition scope leaves the same transport available.
const restricted=createBoardMatch({...settings,board:{...board,competitionStations:[starts.runner,...starts.hunters]}});
const options={teamCount:3,seed:42,encounter:'denied'};
assert.deepEqual(restricted(options).result,run(options).result);
assert.throws(()=>createBoardMatch({...settings,clock:{...clock,deadline:board.input.horizon+1}}));
assert.throws(()=>createBoardMatch({...settings,facilities:['missing']}));
console.log('59-station P01 match: absolute movement, capture, cap, holds, safety, readiness and replay checks passed');
