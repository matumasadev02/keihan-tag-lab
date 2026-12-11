import assert from 'node:assert/strict';
import {hunterPublicHistory} from './hunter-public-history.mjs';
const base={inning:'i1',runner:'A',hunterIds:['B'],at:5,start:2,absolute:true,stations:['a','b','c','d'],regions:{west:['a','b'],east:['c','d']}};
const notice={inningId:'i1',recipientTeamId:'A',frame:{slot:5,teamId:'B',region:'east',observedAt:4}};
const r=hunterPublicHistory({...base,notices:[notice]});
assert.deepEqual(r,[{id:'B',initialStations:['a','b','c','d'],history:[{observedAt:4,publishedAt:5,stations:['c','d']}]}]);
assert.deepEqual(hunterPublicHistory({...base,notices:[notice],actualHunterStation:'a'}),r);
assert.deepEqual(hunterPublicHistory({...base,notices:[{...notice,frame:{...notice.frame,region:null,observedAt:null}}]})[0].history,[{observedAt:5,publishedAt:5,stations:null}]);
for(const n of [{...notice,recipientTeamId:'B'},{...notice,inningId:'i2'},{...notice,frame:{...notice.frame,slot:6}},{...notice,frame:{...notice.frame,teamId:'A'}},{...notice,frame:{...notice.frame,stationId:'c'}}])assert.throws(()=>hunterPublicHistory({...base,notices:[n]}),TypeError);
console.log('Hunter publication recipient, delay, source, missing and private-field checks passed');

import {chooseRunnerVisit} from './runner-visit-lookahead.mjs';
import {researchAvoidanceChoice} from '../../engine/phase4-baseline/research-loop.mjs';
// Both b and c are valid mission targets; d is not reachable from either.
// A known hunter at b should select c, never the non-mission action to d.
const stations=['a','b','c','d'],board={kind:'synthetic-board-input',input:{horizon:20,stations,trips:[],
 walks:['b','c','d'].map(toStationId=>({linkId:'a'+toStationId,fromStationId:'a',toStationId,duration:1})),
 buffers:{initial:0,walk:1,samePlatform:1,differentPlatform:1}},competitionStations:stations};
const context={kind:'initial',arrivedAt:0},walk=s=>JSON.stringify(['walk','a'+s]);
const legalIds=['wait',walk('b'),walk('c'),walk('d')];
const visit=chooseRunnerVisit({board,at:0,start:0,cap:12,deadline:1,ownStation:'a',context,targets:['b','c'],baseline:{actionId:walk('b'),rng:123},legalIds,includeAllowedIds:true});
assert.deepEqual(visit.allowedIds,[walk('b'),walk('c')].sort());
const research={board,absolute:false,cap:12,waitSeconds:1,regions:{a:['a'],b:['b'],c:['c'],d:['d']},config:{maxStates:10000}};
const picked=researchAvoidanceChoice({research,inning:'i1',runner:'A',hunterIds:['B'],start:0,at:0,ownStation:'a',context,notices:[{inningId:'i1',recipientTeamId:'A',frame:{slot:0,teamId:'B',region:'b',observedAt:0}}],baseline:visit,legalIds,missionActive:true});
assert.equal(picked.actionId,walk('c'));assert.equal(picked.rng,123);
assert.deepEqual(picked.allowedIds,visit.allowedIds);
console.log('Mission-compatible avoidance positive control passed');
