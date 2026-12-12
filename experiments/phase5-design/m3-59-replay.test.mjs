import assert from 'node:assert/strict';
import {plan,compareInput} from './m3-59-replay.mjs';
import {profiles,settingsFor} from './long-balance.mjs';
assert.equal(plan.finalLocked,true);assert.equal(plan.seed,100054);
const s=settingsFor(profiles[0],'public-greedy',2);
assert.equal(s.board.input.stations.length,59);
const start=s.clock.h0,at=start+1,c=s.researchLoop;
const input={board:s.board,at,start,deadline:at+600,cap:start+s.clock.T,slot:0,seed:plan.seed,method:'M2a',weights:c.weights,targetDifficulty:500,
 initialStations:c.initialStations,inningId:'i1',runner:'A',regions:s.regionConfig.regions,frames:[],pois:[],templates:[{id:'stay',kind:'visit-any',stationIds:[c.initialStations[0]]}],
 waitSeconds:s.clock.waitSeconds,maxStations:59,maxStates:10000,maxSets:10000,strictInterior:true,eventMode:true,longVisitMode:true,optimize:true,includeDiagnostics:true,maxMetricNodes:50000,maxTotalNodes:10000,maxTotalSets:10000};
const x=compareInput(input);
assert.equal(x.rows.length,6);
assert.ok(x.control.publicOutput.proposal);
assert.equal(x.rows.find(r=>r.case==='empty').publicOutput.proposal,null);
assert.equal(x.rows.find(r=>r.case==='invalid').replayStatus,'invalid');
assert.equal(x.rows.find(r=>r.case==='unavailable').replayStatus,'unavailable');
console.log('M3_59 public history replay smoke passed');
