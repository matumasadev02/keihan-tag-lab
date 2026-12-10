import assert from 'node:assert/strict';
import {createBoardActions} from '../../../engine/phase4-baseline/board-actions.mjs';
import {commonVisits} from './common-visits.mjs';
const stop=(stationId,arrival,departure,canBoard,canAlight,platformId='p')=>({stationId,arrival,departure,canBoard,canAlight,platformId});
const stations=['a','b','c','d'];
const input={horizon:20,stations,trips:[
 {tripId:'t',serviceId:'s',stops:[stop('a',3,3,true,false),stop('b',5,5,false,true)]},
 {tripId:'later',serviceId:'s',stops:[stop('a',6,6,true,false),stop('b',8,8,false,true)]}],
 walks:[],buffers:{initial:0,walk:2,samePlatform:1,differentPlatform:4}};
const actions=createBoardActions({kind:'synthetic-board-input',input,competitionStations:stations});
const root=(stationId,context)=>({stationId,context});
const good=root('a',{kind:'alight',arrivedAt:0,platformId:'p'});
const other=root('a',{kind:'alight',arrivedAt:0,platformId:'other'});
const initial=root('a',{kind:'initial',arrivedAt:0});
const base={at:2,deadline:5,cap:10,stations,roots:[good],targets:['b','a'],actions};
const expected=(kind,candidates)=>({kind,candidates});
assert.deepEqual(commonVisits(base),expected('candidate-set',['a','b']));
assert.deepEqual(commonVisits({...base,roots:[other]}),expected('candidate-set',['a']));
assert.deepEqual(commonVisits({...base,roots:[good,other,initial]}),expected('candidate-set',['a']));
assert.deepEqual(commonVisits({...base,roots:[good,other],deadline:8}),expected('candidate-set',['a','b']));
assert.deepEqual(commonVisits({...base,roots:[good,root('c',{kind:'initial',arrivedAt:0})]}),expected('no-common-candidate',[]));
assert.deepEqual(commonVisits({...base,roots:[]}),expected('unknown',[]));
assert.deepEqual(commonVisits({...base,observation:{observedAt:1,stations:['c']}}),commonVisits(base));
assert.deepEqual(commonVisits({...base,observation:{observedAt:2,stations:['c']}}),expected('unknown',[]));
assert.deepEqual(commonVisits({...base,roots:[other,good]}),commonVisits({...base,roots:[good,other]}));
assert.throws(()=>commonVisits({...base,deadline:10}),TypeError);
console.log('4-station common visit and wait/transfer context checks passed');
