import assert from 'node:assert/strict';
import {createBoardActions} from '../../engine/phase4-baseline/board-actions.mjs';
import {commonCommittedVisits} from './committed-visits.mjs';
const stations=['a','b','c','d'];
const stop=(stationId,at,canBoard,canAlight,platformId='p')=>({stationId,arrival:at,departure:at,canBoard,canAlight,platformId});
const input={horizon:20,stations,trips:[
 {tripId:'t',serviceId:'t',stops:[stop('b',4,true,false),stop('c',6,false,true)]},
 {tripId:'u',serviceId:'u',stops:[stop('b',8,true,false),stop('c',10,false,true)]}
],walks:[],buffers:{initial:0,walk:2,samePlatform:1,differentPlatform:4}};
const actions=createBoardActions({kind:'synthetic-board-input',input,competitionStations:stations});
const base={at:2,deadline:6,cap:12,stations,targets:stations,actions};
const rail={mode:'on-train',fromStationId:'a',toStationId:'b',arrivalAt:3,platformId:'p'};
const other={...rail,platformId:'other'};
const walk={mode:'walking',fromStationId:'a',toStationId:'b',arrivalAt:3};
const station={mode:'station',stationId:'b',context:{kind:'initial',arrivedAt:0}};
const wait={mode:'waiting',stationId:'b',readyAt:3,context:{kind:'alight',arrivedAt:1,platformId:'other'}};
const transfer={...wait,mode:'transfer'};
const get=(roots,extra={})=>commonCommittedVisits({...base,...extra,roots});
assert.deepEqual(get([rail]),{kind:'candidate-set',candidates:['b','c']});
assert.deepEqual(get([other]),{kind:'candidate-set',candidates:['b']});
assert.deepEqual(get([walk]),{kind:'candidate-set',candidates:['b']});
assert.deepEqual(get([rail,station,walk]),{kind:'candidate-set',candidates:['b']});
assert.deepEqual(get([wait,transfer]),{kind:'candidate-set',candidates:['b']});
assert.deepEqual(get([rail,other,walk,wait],{deadline:10}),{kind:'candidate-set',candidates:['b','c']});
assert.deepEqual(get([{...rail,arrivalAt:6}]),{kind:'candidate-set',candidates:['b']});
assert.deepEqual(get([{...rail,arrivalAt:7}]),{kind:'no-common-candidate',candidates:[]});
assert.deepEqual(get([{...wait,readyAt:7}]),{kind:'candidate-set',candidates:['b']});
assert.deepEqual(get([]),{kind:'unknown',candidates:[]});
assert.deepEqual(get([walk,rail]),get([rail,walk]));
assert.throws(()=>get([{...rail,arrivalAt:2}]),TypeError);
console.log('4-station committed root, arrival boundary, transfer and wait checks passed');
