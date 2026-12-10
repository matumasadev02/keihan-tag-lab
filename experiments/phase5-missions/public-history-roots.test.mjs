import assert from 'node:assert/strict';
import {enumeratePublicRoots} from './public-history-roots.mjs';
import {commonCommittedVisits} from './committed-visits.mjs';
import {createBoardActions} from '../../engine/phase4-baseline/board-actions.mjs';
const stations=['a','b','c','d'];
const stop=(stationId,at,canBoard,canAlight,platformId='p')=>({stationId,arrival:at,departure:at,canBoard,canAlight,platformId});
const input={horizon:20,stations,trips:[
 {tripId:'t',serviceId:'t',stops:[stop('a',1,true,false),stop('b',4,false,true)]},
 {tripId:'u',serviceId:'u',stops:[stop('b',6,true,false),stop('c',8,false,true)]}
],walks:[{linkId:'ad',fromStationId:'a',toStationId:'d',duration:3}],buffers:{initial:0,walk:2,samePlatform:1,differentPlatform:4}};
const board={kind:'synthetic-board-input',input,competitionStations:stations};
const base={board,at:2,cap:12,initialStations:['a'],history:[]};
const raw=enumeratePublicRoots(base);
assert.equal(raw.kind,'enumerated');
assert.ok(raw.roots.some(s=>s.mode==='on-train'&&s.toStationId==='b'&&s.arrivalAt===4));
assert.ok(raw.roots.some(s=>s.mode==='walking'&&s.toStationId==='d'));
assert.ok(raw.roots.some(s=>s.mode==='station'&&s.stationId==='a'));
const observation={observedAt:1,publishedAt:2,stations:['a']};
const filtered=enumeratePublicRoots({...base,history:[observation]});
assert.ok(filtered.roots.some(s=>s.mode==='on-train'));
assert.ok(filtered.roots.every(s=>s.mode!=='walking'||s.arrivalAt>=4));
assert.deepEqual(enumeratePublicRoots({...base,history:[{observedAt:1,publishedAt:2,stations:null}]}),raw);
assert.deepEqual(enumeratePublicRoots({...base,history:[{...observation,stations:['c']}]}),{kind:'inconsistent-public-history',roots:[]});
assert.deepEqual(enumeratePublicRoots({...base,maxStates:1}),{kind:'budget-exhausted',roots:[]});
assert.throws(()=>enumeratePublicRoots({...base,history:[{...observation,publishedAt:3}]}),TypeError);
const wait=enumeratePublicRoots({...base,at:2,waitSeconds:3});
assert.ok(wait.roots.some(s=>s.mode==='waiting'&&s.context.arrivedAt===0));
const end=enumeratePublicRoots({...base,at:4,history:[{observedAt:4,publishedAt:4,stations:['b']}]});
assert.deepEqual(end.roots,[{mode:'station',stationId:'b',context:{kind:'alight',arrivedAt:4,platformId:'p'}}]);
const visits=commonCommittedVisits({at:4,deadline:8,cap:12,stations,roots:end.roots,targets:stations,actions:createBoardActions(board)});
assert.deepEqual(visits,{kind:'candidate-set',candidates:['b','c']});
assert.deepEqual(enumeratePublicRoots({...base,initialStations:['a','c']}),enumeratePublicRoots({...base,initialStations:['c','a']}));
console.log('4-station public history and legal commitment enumeration checks passed');
