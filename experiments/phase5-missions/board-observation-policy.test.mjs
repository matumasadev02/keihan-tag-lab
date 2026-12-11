import assert from 'node:assert/strict';
import {checkBoardVisit as check} from './board-observation-policy.mjs';
const stations=['a','b','c','d'];
const stop=(stationId,at,canBoard,canAlight,platformId)=>({stationId,arrival:at,departure:at,canBoard,canAlight,platformId});
const board={kind:'synthetic-board-input',input:{horizon:20,stations,trips:[{tripId:'t',serviceId:'t',stops:[stop('a',0,true,false,'p'),stop('c',4,false,true,'q')]}],walks:[{linkId:'bc',fromStationId:'b',toStationId:'c',duration:3}],buffers:{initial:0,walk:2,samePlatform:1,differentPlatform:4}},competitionStations:stations};
const base={board,at:0,deadline:4,cap:12,initialStations:['a','b'],history:[],targets:['c']};
assert.equal(check(base).kind,'feasible');
assert.equal(check({...base,deadline:3}).kind,'infeasible');
assert.equal(check({...base,initialStations:['a','d']}).kind,'infeasible');
assert.equal(check({...base,at:1,initialStations:['a']}).kind,'infeasible'); // wait and train are both possible
assert.equal(check({...base,at:1,initialStations:['a'],history:[{observedAt:1,publishedAt:1,stations:['a']}]}).kind,'infeasible');
assert.equal(check({...base,initialStations:['a'],targets:['a']}).kind,'feasible');
assert.equal(check({...base,maxStates:1}).kind,'budget-exhausted');
assert.equal(check({...base,history:[{observedAt:0,publishedAt:0,stations:['d']}]}).kind,'inconsistent-public-history');
assert.deepEqual(check({...base,actualStation:'a'}),check({...base,actualStation:'b'}));
console.log('Board observation-policy synthetic visit checks passed');
