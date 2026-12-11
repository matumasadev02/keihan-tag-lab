import assert from 'node:assert/strict';
import {chooseBeliefAction as choose} from './belief-action.mjs';
import {createBoardActions} from '../../engine/phase4-baseline/board-actions.mjs';
const stations=['a','b','c','d'];
const board={kind:'synthetic-board-input',input:{horizon:20,stations,trips:[],walks:[{linkId:'ab',fromStationId:'a',toStationId:'b',duration:1}],buffers:{initial:0,walk:2,samePlatform:1,differentPlatform:4}},competitionStations:stations};
const base={board,at:0,cap:12,ownStation:'a',context:{kind:'initial',arrivedAt:0},teamId:'H',initialStations:['b'],history:[],seed:42};
const r=choose(base);
assert.equal(r.actionId,JSON.stringify(['walk','ab']));
assert.equal(r.rng,(Math.imul(42,1664525)+1013904223)>>>0);
assert.deepEqual(choose({...base,actualOpponentStation:'d'}),r);
const legal=createBoardActions(board).candidates({position:{mode:'station',stationId:'a',readyAt:0},context:base.context,at:0,start:0,cap:12,waitSeconds:1}).map(x=>x.hint.actionId);
for(const extra of [{maxStates:1,initialStations:['b','c']},{history:[{observedAt:0,publishedAt:0,stations:['c']}]},{initialStations:['d']}]){
 const a=choose({...base,...extra});assert.ok(legal.includes(a.actionId));assert.equal(a.rng,r.rng);assert.notEqual(a.reason,'belief-station-presence');
}
assert.throws(()=>choose({...base,history:[{observedAt:0,publishedAt:1,stations:['b']}]}),TypeError);
console.log('Belief-guided legal action fixture checks passed');
