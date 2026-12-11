import assert from 'node:assert/strict';
import {enumeratePublicRoots} from '../phase5-missions/public-history-roots.mjs';
import {estimatePublicBelief} from './public-belief.mjs';
const stations=['a','b','c','d'];
const stop=(stationId,arrival,departure,canBoard,canAlight,platformId='p')=>({stationId,arrival,departure,canBoard,canAlight,platformId});
const trip=(tripId,stops)=>({tripId,serviceId:tripId,stops});
const board={kind:'synthetic-board-input',input:{horizon:300,stations,walks:[],trips:[
 trip('old',[stop('a',5,5,true,false),stop('d',8,8,false,true)]),
 trip('late',[stop('a',100,100,true,false),stop('b',103,104,false,true),stop('c',106,106,false,true)]),
 trip('transfer',[stop('b',104,104,true,false),stop('d',108,108,false,true)])
],buffers:{initial:0,walk:1,samePlatform:1,differentPlatform:3}},competitionStations:stations};
const base={board,start:100,cap:112,initialStations:['a'],history:[]};
const at101=enumeratePublicRoots({...base,at:101});
assert.equal(at101.kind,'enumerated');
assert.ok(at101.roots.some(s=>s.mode==='on-train'&&s.toStationId==='b'&&s.arrivalAt===103));
assert.ok(at101.roots.some(s=>s.mode==='on-train'&&s.toStationId==='c'&&s.arrivalAt===106));
assert.ok(at101.roots.every(s=>s.toStationId!=='d'));
const h=[{observedAt:103,publishedAt:104,stations:['b']}];
const at108=enumeratePublicRoots({...base,at:108,history:h});
assert.ok(at108.roots.some(s=>s.stationId==='d'));
const belief=estimatePublicBelief({...base,at:108,history:h});
assert.equal(belief.kind,'estimated-belief');
assert.deepEqual(belief.distribution.map(x=>x.state),at108.roots);
assert.ok(Math.abs(belief.distribution.reduce((sum,x)=>sum+x.mass,0)-1)<1e-12);
assert.throws(()=>enumeratePublicRoots({...base,at:104,history:[{observedAt:99,publishedAt:104,stations:['a']}]}),TypeError);
assert.throws(()=>estimatePublicBelief({...base,at:103,history:h}),TypeError);
assert.throws(()=>enumeratePublicRoots({...base,at:99}),TypeError);
assert.throws(()=>estimatePublicBelief({...base,at:108,cap:221}),TypeError);
console.log('Absolute clock, rail transfer, delayed observation and belief support checks passed');
