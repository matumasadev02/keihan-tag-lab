import assert from 'node:assert/strict';
import {createP02} from './p02-policy.mjs';
const table={horizon:12,stations:['a','b','c','d'],trips:[],
  walks:[{linkId:'ac',fromStationId:'a',toStationId:'c',duration:2},{linkId:'ab',fromStationId:'a',toStationId:'b',duration:2},
    {linkId:'bc',fromStationId:'b',toStationId:'c',duration:3},{linkId:'bd',fromStationId:'b',toStationId:'d',duration:2}],
  buffers:{initial:0,walk:0,samePlatform:0,differentPlatform:0}};
const p=createP02(table,{west:['a','b'],east:['c','d']});
const base={teamId:'H',at:4,role:'hunter',ownPosition:{mode:'station',stationId:'a',readyAt:0},publishedLocations:[],
  actionHints:[{actionId:'wait',kind:'wait',destination:null},{actionId:'b',kind:'route-query',destination:'b'},{actionId:'c',kind:'route-query',destination:'c'}],
  regionNotices:[{slot:4,teamId:'R',region:'east',observedAt:4}]};
const options=[{actionId:'wait',stationId:'a',readyAt:6},{actionId:'b',stationId:'b',readyAt:6},{actionId:'c',stationId:'c',readyAt:6}];
assert.equal(p.choose(base,options,42).actionId,'c');
assert.deepEqual(p.choose(base,options,42),p.choose({...base,secret:{position:'d'}},options.toReversed(),42));
assert.equal(p.choose({...base,role:'runner',regionNotices:[]},options,42).actionId,'wait');
assert.equal(p.choose({...base,regionNotices:[{slot:4,teamId:'R',region:null,observedAt:null}]},options,42).actionId,'wait');
assert.throws(()=>p.choose(base,[...options.slice(0,2),{...options[2],secret:'a'}],42));
assert.throws(()=>p.choose(base,[...options.slice(0,2),{...options[2],stationId:'d'}],42));
assert.throws(()=>p.choose(base,[...options.slice(0,2),options[0]],42));
assert.throws(()=>p.choose(base,[],42));
console.log('P02 public-route greedy policy checks passed');
