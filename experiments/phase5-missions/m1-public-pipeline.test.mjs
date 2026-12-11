import assert from 'node:assert/strict';
import {generateFixtureMission} from './m1-public-pipeline.mjs';
const stations=['a','b','c','d'];
const board={kind:'synthetic-board-input',input:{horizon:20,stations,trips:[],walks:[],buffers:{initial:0,walk:2,samePlatform:1,differentPlatform:4}},competitionStations:stations};
const templates=[{id:'a-only',kind:'visit-any',stationIds:['a']},{id:'statue',kind:'attribute',attribute:'statue'}];
const pois=[{id:'p1',stationId:'a',attribute:'statue',confirmed:true},{id:'p2',stationId:'b',attribute:'statue',confirmed:true}];
const base={board,at:2,deadline:5,cap:12,slot:1,seed:42,initialStations:['a','b'],history:[],pois,templates};
const result=generateFixtureMission(base);
assert.deepEqual(result.publicOutput,{slot:1,at:2,proposal:{templateId:'statue',kind:'attribute',deadline:5,attribute:'statue'}});
assert.equal(result.nextSeed,(Math.imul(42,1664525)+1013904223)>>>0);
assert.deepEqual(generateFixtureMission({...base,initialStations:['b','a'],pois:[...pois].reverse(),templates:[...templates].reverse()}),result);
assert.deepEqual(generateFixtureMission({...base,privateActualStation:'a'}),generateFixtureMission({...base,privateActualStation:'b'}));
const multi=generateFixtureMission({...base,templates:[{id:'any',kind:'visit-any',stationIds:['b','a']}]});
assert.deepEqual(multi.publicOutput.proposal.stationIds,['a','b']);
for(const extra of [{pois:[pois[0],{...pois[1],confirmed:false}]},{templates:[]},{history:[{observedAt:2,publishedAt:2,stations:['d']}]},{maxStates:1}]){
 const none=generateFixtureMission({...base,...extra});
 assert.deepEqual(none.publicOutput,{slot:1,at:2,proposal:null});
 assert.equal(none.nextSeed,result.nextSeed);
}
assert.throws(()=>generateFixtureMission({...base,pois:[...pois,{...pois[0]}]}),TypeError);
assert.throws(()=>generateFixtureMission({...base,deadline:12}),TypeError);
console.log('M1 integrated public fixture, disjoint reachable stations and attribute checks passed');
