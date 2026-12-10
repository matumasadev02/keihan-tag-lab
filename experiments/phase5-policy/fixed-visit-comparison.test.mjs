import assert from 'node:assert/strict';
import {runFixedVisit} from './fixed-visit-comparison.mjs';
const stations=['a','b','c','d'];
const stop=(stationId,at,canBoard,canAlight)=>({stationId,arrival:at,departure:at,canBoard,canAlight,platformId:'p'});
const input={horizon:20,stations,trips:[
 {tripId:'t',serviceId:'t',stops:[stop('a',3,true,false),stop('b',5,false,true)]},
 {tripId:'u',serviceId:'u',stops:[stop('b',6,true,false),stop('c',8,false,true)]}
],walks:[{linkId:'ad',fromStationId:'a',toStationId:'d',duration:2}],buffers:{initial:0,walk:2,samePlatform:1,differentPlatform:4}};
const board={kind:'synthetic-board-input',input,competitionStations:stations};
const base={board,startStation:'a',target:'c',sampleAt:8,cap:12,maxDepth:8,maxNodes:1000};
let pairs=0;
for(const seed of [100000,100001,100002,100003]){
 const a=runFixedVisit({...base,seed,policy:'P02'}),b=runFixedVisit({...base,seed,policy:'C1'});
 assert.deepEqual(runFixedVisit({...base,seed,policy:'C1'}),b);
 assert.equal(a.at,8);assert.equal(b.at,8);
 assert.equal(a.trace[0].rng,b.trace[0].rng);
 assert.equal(b.achieved,true);
 pairs++;
}
assert.equal(pairs,4);
assert.throws(()=>runFixedVisit({...base,seed:0,policy:'P03'}),TypeError);
console.log('Four paired solo fixed visit fixtures passed (no opponent or full match)');
