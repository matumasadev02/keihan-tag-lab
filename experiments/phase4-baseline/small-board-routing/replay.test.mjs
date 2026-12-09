import assert from 'node:assert/strict';
import { createRoutingEngine } from '../../../engine/routing/earliest-arrival.mjs';
import { CONTRACT_VERSION, validateScenario, validateEnvelope } from '../input-contract/contract.mjs';

const scenario = { contractVersion: CONTRACT_VERSION, scenarioId:'board-a', dataVersion:'synthetic-v1',
  ruleVersion:'D001-D036', experimentConfigId:'routing-v1', timetableId:'shared-v1', seed:42,
  timeUnit:'second', movementCost:'none', mode:'synthetic' };
const stations = ['A','B','C','D'];
const scope = { matchId:'m1', inningId:'i1', teamIds:['R','H1'], systemIds:['S'] };
const trip = {tripId:'t1',serviceId:'s1',stops:[
  {stationId:'A',platformId:'p',arrival:0,departure:60,canBoard:true,canAlight:true},
  {stationId:'B',platformId:'p',arrival:120,departure:130,canBoard:true,canAlight:true},
  {stationId:'C',platformId:'p',arrival:180,departure:180,canBoard:false,canAlight:true}
]};
const board = { horizon:300, stations, buffers:{initial:0,walk:20,samePlatform:30,differentPlatform:90},
  trips:[trip], walks:[{linkId:'bc-walk',fromStationId:'B',toStationId:'C',duration:90}] };
const engine = createRoutingEngine(board);

// Internal candidate only: not an observation, executed action, or evidence.
function candidate(request, state, deadline) {
  if (validateEnvelope(request,scope) !== 'well-formed' || request.type !== 'action' ||
      request.kind !== 'route-query' || !stations.includes(request.payload.destination) ||
      request.ownerId !== state.teamId || request.occurredAt !== state.at ||
      request.receivedAt !== state.at) return {kind:'rejected'};
  const route = engine.earliestArrival({origin:state.station, destination:request.payload.destination,
    startTime:state.at, deadline});
  return route === null ? {kind:'unreachable'} : {kind:'candidate',route};
}
const query = (destination, patch = {}) => ({contractVersion:CONTRACT_VERSION,type:'action',id:'q1',
  matchId:'m1',inningId:'i1',ownerId:'R',kind:'route-query',occurredAt:0,receivedAt:0,
  receiptSequence:1,payload:{destination},...patch});
const state = {teamId:'R',station:'A',at:0};
assert.equal(validateScenario(scenario),true);
const first = candidate(query('C'),state,300);
assert.equal(first.kind,'candidate');
assert.equal(first.route.arrivalTime,180);
assert.deepEqual(candidate(query('C'),state,300),first);
assert.equal(candidate(query('D'),state,300).kind,'unreachable');
assert.equal(candidate(query('C'),state,179).kind,'unreachable');
assert.equal(candidate(query('Z'),state,300).kind,'rejected');
assert.equal(candidate(query('C',{ownerId:'H1'}),state,300).kind,'rejected');
assert.equal(candidate(query('C',{inningId:'old'}),state,300).kind,'rejected');
assert.equal(candidate(query('C',{occurredAt:1,receivedAt:1}),state,300).kind,'rejected');
assert.equal(candidate(query('A'),state,300).route.arrivalTime,0);
assert.equal(candidate(query('C'),{...state,station:'B'},300).route.arrivalTime,90);
assert.deepEqual(state,{teamId:'R',station:'A',at:0});
console.log('13 small-board routing assertions passed');
