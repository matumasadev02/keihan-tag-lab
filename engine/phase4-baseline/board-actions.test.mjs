import assert from 'node:assert/strict';
import {createBoardActions} from './board-actions.mjs';
import {createRailTransitions} from './rail-transitions.mjs';
import {loadBoardInput} from './board-input.mjs';
import {loadGraph} from '../../scripts/validate-graph.mjs';
const stop=(stationId,arrival,departure,canBoard,canAlight,platformId='p')=>({stationId,arrival,departure,canBoard,canAlight,platformId});
const input={horizon:100,stations:['a','b','c','d'],trips:[
 {tripId:'t',serviceId:'s',stops:[stop('a',10,10,true,false),stop('b',20,22,true,false),stop('c',30,31,true,true),stop('d',40,40,false,true)]},
 {tripId:'later',serviceId:'s',stops:[stop('a',50,50,true,false),stop('c',60,60,false,true)]}],
 walks:[{linkId:'ab',fromStationId:'a',toStationId:'b',duration:5}],buffers:{initial:0,walk:2,samePlatform:1,differentPlatform:4}};
const board={kind:'synthetic-board-input',input,competitionStations:['a','d']},engine=createBoardActions(board);
const scope={position:{mode:'station',stationId:'a',readyAt:10},context:{kind:'initial',arrivedAt:10},start:10,at:10,cap:40,waitSeconds:10};
const rows=engine.candidates(scope);
assert.equal(rows.length,4);
assert.deepEqual(rows.filter(r=>r.plan[0]?.kind==='board').map(r=>r.stationId),['c','d']);
const toD=rows.find(r=>r.stationId==='d');
assert.deepEqual(toD.plan.map(a=>a.kind),['board','continue','continue','alight']);
const rail=createRailTransitions(input);
let p=rail.board({stationId:'a',at:10,readyAt:10,action:toD.plan[0]}).position;
for(const action of toD.plan.slice(1)){
 assert.equal(engine.competitionEligible(p),false);
 p=rail.arrive({position:p,at:action.start,action}).position;
}
assert.equal(p.stationId,'d');assert.equal(engine.competitionEligible(p),true);
assert.equal(engine.competitionEligible({mode:'station',stationId:'c',readyAt:30}),false);
assert.ok(!engine.candidates({...scope,cap:29}).some(r=>r.plan[0]?.kind==='board'));
assert.ok(!engine.candidates({...scope,context:{kind:'alight',platformId:'other',arrivedAt:9},start:9}).some(r=>r.plan[0]?.kind==='board'));
assert.ok(!engine.candidates({...scope,at:11,position:{...scope.position,readyAt:11}}).some(r=>r.plan[0]?.kind==='board'));
const later=engine.candidates({...scope,start:45,at:50,cap:70,position:{...scope.position,readyAt:50},context:{kind:'initial',arrivedAt:45}});
assert.equal(later.find(r=>r.plan[0]?.kind==='board').plan[0].tripId,'later');
const graph=loadGraph(),competitionStations=graph.stations.map(s=>s.id);
const full=loadBoardInput({competitionStations,scheduleOptions:{horizon:23400,firstDeparture:0,lastDeparture:23400,dwellSeconds:20,seed:20261202,buffers:{initial:0,walk:120,samePlatform:60,differentPlatform:180}}});
const t=full.input.trips.find(t=>t.stops.length>=3&&t.stops[0].departure>=3600);
const start=t.stops[0].departure,stationId=t.stops[0].stationId;
const options=createBoardActions(full).candidates({position:{mode:'station',stationId,readyAt:start},context:{kind:'initial',arrivedAt:start},
  start,at:start,cap:23400,waitSeconds:120});
assert.ok(options.some(r=>r.plan[0]?.tripId===t.tripId&&r.plan.some(a=>a.kind==='continue')));
console.log('Absolute board candidate and competition boundary checks passed');
