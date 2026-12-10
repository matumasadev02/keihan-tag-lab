import assert from 'node:assert/strict';
import {loadBoardInput} from '../../../engine/phase4-baseline/board-input.mjs';
import {createRailTransitions} from '../../../engine/phase4-baseline/rail-transitions.mjs';
import {refineKnownStops} from '../../physical-stop-refinement/refine.mjs';
import {competitionStations,scheduleOptions} from './run.mjs';
import hankyu from '../../../data/keihan-3way/hankyu-service-patterns.json' with {type:'json'};

const base=loadBoardInput({scheduleOptions,competitionStations});
const refined=refineKnownStops({manifest:base.manifest},{input:base.input,
  provenance:base.input.trips.map(t=>({tripId:t.tripId,originalTripId:t.tripId}))},hankyu,false);
const trip=refined.input.trips.find(t=>t.stops.some(s=>refined.hiddenIds.includes(s.stationId)));
assert.ok(trip,'fixture includes a projected segment across a mapped physical stop');
const index=trip.stops.findIndex(s=>refined.hiddenIds.includes(s.stationId));
const previous=trip.stops[index-1],hidden=trip.stops[index],next=trip.stops[index+1];
assert.ok(previous&&next);assert.equal(hidden.canBoard,false);assert.equal(hidden.canAlight,false);
const rail=createRailTransitions(refined.input);
const boarded=rail.board({stationId:previous.stationId,at:previous.departure,readyAt:previous.departure,
 action:{kind:'board',tripId:trip.tripId,fromIndex:index-1,toIndex:index,from:previous.stationId,to:hidden.stationId,
 departure:previous.departure,end:hidden.arrival}});
assert.equal(boarded.kind,'committed');
const passed=rail.arrive({position:boarded.position,at:hidden.arrival,
 action:{kind:'continue',tripId:trip.tripId,fromIndex:index,toIndex:index+1,from:hidden.stationId,to:next.stationId,
 start:hidden.arrival,departure:hidden.departure,end:next.arrival}});
assert.equal(passed.kind,'committed');assert.equal(passed.position.mode,'on-train');
assert.equal(passed.position.toStationId,next.stationId);assert.equal(passed.position.arrivalAt,next.arrival);
assert.equal(rail.arrive({position:boarded.position,at:hidden.arrival,
 action:{kind:'alight',tripId:trip.tripId,stopIndex:index,station:hidden.stationId,start:hidden.arrival,end:hidden.arrival}}).reason,'invalid-alight');
assert.ok(!competitionStations.includes(hidden.stationId));
console.log('Closed physical stop is passed aboard without station presence or alighting');
