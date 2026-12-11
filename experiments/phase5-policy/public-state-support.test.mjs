import assert from 'node:assert/strict';
import {estimatePublicSupport} from './public-state-support.mjs';
const stations=['a','b','c','d'];
const board={kind:'synthetic-board-input',input:{horizon:20,stations,trips:[],walks:[{linkId:'ac',fromStationId:'a',toStationId:'c',duration:3}],buffers:{initial:0,walk:2,samePlatform:1,differentPlatform:4}},competitionStations:stations};
const base={board,at:1,cap:12,initialStations:['a','b'],history:[]};
const r=estimatePublicSupport(base);
assert.equal(r.kind,'estimated-support');
assert.deepEqual(r.stationIds,['a','b']);
assert.ok(r.commitments.some(x=>x.mode==='walking'&&x.fromStationId==='a'&&x.toStationId==='c'&&x.arrivalAt===3));
assert.deepEqual(estimatePublicSupport({...base,initialStations:['b','a']}),r);
assert.deepEqual(estimatePublicSupport({...base,actualStation:'a'}),estimatePublicSupport({...base,actualStation:'d'}));
assert.deepEqual(estimatePublicSupport({...base,history:[{observedAt:1,publishedAt:1,stations:null}]}),r);
const seen=estimatePublicSupport({...base,history:[{observedAt:1,publishedAt:1,stations:['b']}]});
assert.deepEqual(seen.stationIds,['b']);assert.deepEqual(seen.commitments,[]);
const impossible=estimatePublicSupport({...base,history:[{observedAt:1,publishedAt:1,stations:['d']}]});
assert.deepEqual(impossible,{kind:'inconsistent-public-history',stationIds:[],commitments:[],rootCount:null});
assert.equal(estimatePublicSupport({...base,maxStates:1}).kind,'budget-exhausted');
assert.throws(()=>estimatePublicSupport({...base,history:[{observedAt:1,publishedAt:2,stations:['b']}]}),TypeError);
const trainBoard={...board,input:{...board.input,trips:[{tripId:'t',serviceId:'t',stops:[
 {stationId:'a',arrival:0,departure:0,canBoard:true,canAlight:false,platformId:'p1'},
 {stationId:'c',arrival:4,departure:4,canBoard:false,canAlight:true,platformId:'p2'}
]}]}};
const trainBase={...base,board:trainBoard,initialStations:['a']};
const train=estimatePublicSupport(trainBase);
assert.ok(train.commitments.some(x=>x.mode==='on-train'&&x.fromStationId==='a'&&x.toStationId==='c'&&x.arrivalAt===4&&x.platformId==='p2'));
assert.deepEqual(estimatePublicSupport({...trainBase,history:[{observedAt:1,publishedAt:1,stations:null}]}),train);
assert.equal(estimatePublicSupport({...trainBase,history:[{observedAt:1,publishedAt:1,stations:['a']}]}).commitments.some(x=>x.mode==='on-train'),false);
assert.ok(estimatePublicSupport({...trainBase,at:4}).stationIds.includes('c'));
console.log('Public state support checks passed; no probability or full match');
