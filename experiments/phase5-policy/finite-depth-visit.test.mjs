import assert from 'node:assert/strict';
import {createBoardActions} from '../../engine/phase4-baseline/board-actions.mjs';
import {finiteDepthVisit} from './finite-depth-visit.mjs';
const stations=['a','b','c','d'];
const stop=(stationId,at,canBoard,canAlight,platformId='p')=>({stationId,arrival:at,departure:at,canBoard,canAlight,platformId});
const input={horizon:20,stations,trips:[
 {tripId:'t',serviceId:'t',stops:[stop('a',3,true,false),stop('b',5,false,true)]},
 {tripId:'u',serviceId:'u',stops:[stop('b',6,true,false),stop('c',8,false,true)]}
],walks:[{linkId:'ad',fromStationId:'a',toStationId:'d',duration:2}],buffers:{initial:0,walk:2,samePlatform:1,differentPlatform:4}};
const actions=createBoardActions({kind:'synthetic-board-input',input,competitionStations:stations});
const base={root:{stationId:'a',context:{kind:'initial',arrivedAt:1}},at:2,deadline:8,cap:12,target:'c',actions,maxDepth:5,maxNodes:1000,fallbackActionId:'wait'};
const found=finiteDepthVisit(base);
assert.equal(found.actionId,'wait');
assert.equal(found.reason,'bounded-visit');
assert.equal(found.estimatedArrival,8);
assert.deepEqual(finiteDepthVisit(base),found);
assert.equal(finiteDepthVisit({...base,maxDepth:2}).reason,'no-visit-in-bound');
assert.deepEqual(finiteDepthVisit({...base,maxNodes:1}),{actionId:'wait',reason:'budget-exhausted',expanded:1});
assert.equal(finiteDepthVisit({...base,target:'a'}).reason,'already-present');
assert.equal(finiteDepthVisit({...base,deadline:7}).reason,'no-visit-in-bound');
assert.equal(finiteDepthVisit({...base,root:{stationId:'a',context:{kind:'alight',arrivedAt:1,platformId:'other'}}}).reason,'no-visit-in-bound');
assert.throws(()=>finiteDepthVisit({...base,fallbackActionId:'illegal'}),TypeError);
const reverse={candidates:x=>[...actions.candidates(x)].reverse()};
assert.deepEqual(finiteDepthVisit({...base,actions:reverse}),found);
// The search must select a different legal first action from the fallback.
const different=finiteDepthVisit({...base,at:3});
assert.equal(different.reason,'bounded-visit');
assert.equal(different.actionId,'["rail","t",0,1]');
assert.notEqual(different.actionId,base.fallbackActionId);
assert.equal(different.estimatedArrival,8);
const walkFallback=finiteDepthVisit({...base,fallbackActionId:'["walk","ad"]'});
assert.equal(walkFallback.reason,'bounded-visit');
assert.equal(walkFallback.actionId,'wait');
console.log('4-station finite-depth visit comparator checks passed');
