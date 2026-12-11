import assert from 'node:assert/strict';
import {compareVisitFixtures} from './visit-paired-integration.mjs';
const stations=['a','b','c','d'];
const stop=(stationId,at,canBoard,canAlight)=>({stationId,arrival:at,departure:at,canBoard,canAlight,platformId:'p'});
const board={kind:'synthetic-board-input',input:{horizon:20,stations,trips:[
 {tripId:'t',serviceId:'t',stops:[stop('a',3,true,false),stop('b',5,false,true)]},
 {tripId:'u',serviceId:'u',stops:[stop('b',6,true,false),stop('c',8,false,true)]}
],walks:[{linkId:'ad',fromStationId:'a',toStationId:'d',duration:2}],buffers:{initial:0,walk:2,samePlatform:1,differentPlatform:4}},competitionStations:stations};
const cases=[{id:'reachable',startStation:'a',target:'c',seed:100004,sampleAt:8,maxDepth:8,maxNodes:1000},
 {id:'unreachable',startStation:'d',target:'c',seed:100004,sampleAt:8,maxDepth:8,maxNodes:1000}];
const base={board,cap:12,cases};
const r=compareVisitFixtures(base);
assert.equal(r.unit,'solo-visit-fixture');
assert.equal(r.summary.pairs,2);assert.equal(r.summary.completePairs,2);
assert.equal(r.results.find(x=>x.key.includes('unreachable')).treatment.achieved,false);
assert.equal(r.results.find(x=>x.key.includes('reachable')).treatment.achieved,true);
for(const x of r.results)assert.equal(r.summary.differences.find(y=>y.key===x.key).delta,Number(x.treatment.achieved)-Number(x.control.achieved));
assert.deepEqual(compareVisitFixtures({...base,cases:[...cases].reverse()}),r);
assert.deepEqual(compareVisitFixtures(base),r);
assert.throws(()=>compareVisitFixtures({...base,cases:[cases[0],cases[0]]}),TypeError);
assert.throws(()=>compareVisitFixtures({...base,cases:[{...cases[0],startStation:'z'}]}),TypeError);
assert.equal(compareVisitFixtures({...base,cases:[]}).summary.meanDifference,null);
console.log('Solo visit experiment paired summary integration passed');
