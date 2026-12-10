import assert from 'node:assert/strict';
import {loadBoardInput} from '../../../engine/phase4-baseline/board-input.mjs';
import {createBoardMatch} from '../../../engine/phase4-baseline/board-match.mjs';
import {scheduleOptions,competitionStations,clock,syntheticRegionConfig} from './run.mjs';

const board=loadBoardInput({scheduleOptions,competitionStations});
const regionConfig={...syntheticRegionConfig,publicationOffsets:[1],observationDelaySeconds:0};
const play=(runner,secondHunter='jr_osaka',missing=false)=>createBoardMatch({board,
  clock:{...clock,h0:371,T:300},starts:{runner,hunters:['jr_kyoto',secondHunter]},facilities:[],
  K:8,Q:16,policyByRole:{runner:'P01',hunter:'P03'},
  regionConfig:{...regionConfig,...(missing?{missingOffsets:[1]}:{})}
})({teamCount:3,seed:42,encounter:'denied',safetyAt:100}).result.boardInnings[0];
const actions=(inning,team)=>inning.events.filter(e=>e.kind==='action'&&e.team===team&&e.at>=372);
const priorAction=(inning,team)=>inning.events.find(e=>e.kind==='action'&&e.team===team&&e.at===371);
const first=play('kh_demachiyanagi');
const runnerVariant=play('kh_kyobashi');
const secondHunterVariant=play('kh_demachiyanagi','jr_takatsuki');

// Both runner starts are in group-b. The public notice is identical, while
// the committed private runner positions remain different.
assert.deepEqual(first.regionNotices,[{slot:372,teamId:'B',region:'group-b',observedAt:372}]);
assert.deepEqual(runnerVariant.regionNotices,first.regionNotices);
const runnerMove=inning=>inning.events.find(e=>e.kind==='action'&&e.team==='B'&&e.at===371);
assert.notDeepEqual(runnerMove(first).position,runnerMove(runnerVariant).position);

// A and C each have a real committed action after the known frame. Changing
// only the runner's private start leaves both hunters' actions unchanged.
for(const hunter of ['A','C']){
  assert.ok(actions(first,hunter).length>0);
  assert.deepEqual(priorAction(runnerVariant,hunter),priorAction(first,hunter));
  assert.deepEqual(actions(runnerVariant,hunter),actions(first,hunter));
}

// Changing C's start leaves A's actual action sequence unchanged under the
// same public notice and committed prefix.
assert.deepEqual(secondHunterVariant.regionNotices,first.regionNotices);
assert.deepEqual(priorAction(secondHunterVariant,'A'),priorAction(first,'A'));
assert.deepEqual(actions(secondHunterVariant,'A'),actions(first,'A'));
const secondHunterMove=inning=>inning.events.find(e=>e.kind==='action'&&e.team==='C'&&e.at===371);
assert.notDeepEqual(secondHunterMove(secondHunterVariant).position,secondHunterMove(first).position);

// Negative control: when the frame is explicitly missing, A chooses a rail
// action at the same decision point; the known-frame check is behaviorally live.
const missing=play('kh_demachiyanagi','jr_osaka',true);
assert.deepEqual(missing.regionNotices,[{slot:372,teamId:'B',region:null,observedAt:null}]);
const hunterAtPublication=inning=>inning.events.find(e=>e.kind==='action'&&e.team==='A'&&e.at===372);
assert.equal(hunterAtPublication(first).actionId,'wait');
assert.equal(hunterAtPublication(missing).position.mode,'on-train');
assert.notEqual(hunterAtPublication(first).actionId,hunterAtPublication(missing).actionId);

console.log('59-station three-team P03 region privacy checks passed');
