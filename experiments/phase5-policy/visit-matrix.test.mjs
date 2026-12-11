import assert from 'node:assert/strict';
import {runFixedVisit} from './fixed-visit-comparison.mjs';
const stations=['a','b','c','d'];
const stop=(stationId,at,canBoard,canAlight)=>({stationId,arrival:at,departure:at,canBoard,canAlight,platformId:'p'});
const board={kind:'synthetic-board-input',input:{horizon:20,stations,trips:[
 {tripId:'t',serviceId:'t',stops:[stop('a',3,true,false),stop('b',5,false,true)]},
 {tripId:'u',serviceId:'u',stops:[stop('b',6,true,false),stop('c',8,false,true)]}
],walks:[{linkId:'ad',fromStationId:'a',toStationId:'d',duration:2}],buffers:{initial:0,walk:2,samePlatform:1,differentPlatform:4}},competitionStations:stations};
let pairs=0;
for(const [startStation,target,sampleAt] of [['a','c',8],['a','c',7],['b','c',8],['d','c',8]])
 for(const seed of [100004,100005])
  for(const maxNodes of [1,1000]){
   const base={board,startStation,target,sampleAt,cap:12,maxDepth:8,maxNodes,seed};
   const a=runFixedVisit({...base,policy:'P02'}),b=runFixedVisit({...base,policy:'C1'});
   assert.deepEqual(runFixedVisit({...base,policy:'C1'}),b);
   assert.equal(a.trace[0].rng,b.trace[0].rng);
   for(const r of [a,b]){assert.equal(r.at,sampleAt);assert.equal(r.achieved,r.stationId===target);assert.ok(r.trace.every((x,i)=>i===0||x.at>r.trace[i-1].at));}
   if(startStation==='d'||(startStation==='a'&&sampleAt===7))assert.equal(b.achieved,false);
   if(startStation==='a'&&sampleAt===8&&maxNodes===1000)assert.equal(b.achieved,true);
   pairs++;
  }
assert.equal(pairs,16);
console.log('16 paired development fixtures checked; not match-level results');
