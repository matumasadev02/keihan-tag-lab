import assert from 'node:assert/strict';
import {loadBoardInput} from '../../../engine/phase4-baseline/board-input.mjs';
import {createBoardActions} from '../../../engine/phase4-baseline/board-actions.mjs';
import {createP02} from '../../../engine/phase4-baseline/p02-policy.mjs';
import {createP03} from '../../../engine/phase4-baseline/p03-policy.mjs';
import {policyInput} from '../../../engine/phase4-baseline/contract.mjs';
import {createBoardMatch} from '../../../engine/phase4-baseline/board-match.mjs';
import {createDefaultBoardMatch,syntheticRegionConfig} from './run.mjs';
import {scheduleOptions,competitionStations,clock,starts,facilities} from './run.mjs';

const policies={runner:'P01',hunter:'P03'};
const p03=createDefaultBoardMatch({policyByRole:policies,regionConfig:syntheticRegionConfig});
for(const teamCount of [2,3]){
  const input={teamCount,seed:42,encounter:'denied'};
  const first=p03(input),replay=p03(input);
  assert.deepEqual(replay,first);
  assert.equal(first.manifest.policyByRole.hunter,'P03');
  assert.equal(first.result.boardInnings.length,teamCount===2?2:3);
  for(const inning of first.result.boardInnings){
    const frames=inning.regionNotices;
    assert.equal(frames.length,2);
    assert.deepEqual(frames.map(f=>f.slot-inning.start),syntheticRegionConfig.publicationOffsets);
    assert.ok(frames.every(f=>!Object.hasOwn(f,'stationId')&&!Object.hasOwn(f,'tripId')&&!Object.hasOwn(f,'path')));
    assert.ok(frames.every(f=>f.teamId===inning.runner));
  }
  if(teamCount===3)assert.ok(first.result.boardInnings.slice(0,2).some(inning=>
    inning.regionNotices.every(frame=>frame.region===null&&frame.observedAt===null)));
  assert.equal(first.result.boardInnings[0].regionNotices[0].slot,first.result.boardInnings[0].start+1680);
}

const p02=createDefaultBoardMatch({policyByRole:{runner:'P01',hunter:'P02'},regionConfig:syntheticRegionConfig});
const p02Plain=createDefaultBoardMatch({policyByRole:{runner:'P01',hunter:'P02'}});
const control={teamCount:2,seed:42,encounter:'denied'};
const withSameView=p02(control),withoutRegion=p02Plain(control);
assert.deepEqual(withSameView.result.boardInnings.map(i=>i.events),withoutRegion.result.boardInnings.map(i=>i.events));
assert.deepEqual(withSameView.result.boardInnings[0].regionNotices,
  p03(control).result.boardInnings[0].regionNotices);

for(const variant of [
  {...syntheticRegionConfig,missingOffsets:[1740]},
  {...syntheticRegionConfig,unverifiedOffsets:[1740]}
]){
  const output=createDefaultBoardMatch({policyByRole:{runner:'P01',hunter:'P02'},regionConfig:variant})(control);
  const [known,unknown]=output.result.boardInnings[0].regionNotices;
  assert.ok(known.region!==null&&known.observedAt!==null);
  assert.equal(unknown.region,null);
  assert.equal(unknown.observedAt,null);
}
const stale=createDefaultBoardMatch({policyByRole:{runner:'P01',hunter:'P02'},
  regionConfig:{...syntheticRegionConfig,maxAgeSeconds:5}})(control).result.boardInnings[0].regionNotices;
assert.ok(stale.every(frame=>frame.region===null&&frame.observedAt===null));

// Same public frame and legal candidates, with a 59-station state where P03
// picks the wait action and P02 picks a rail action.
const board=loadBoardInput({scheduleOptions,competitionStations});
const actions=createBoardActions(board);
const at=372,stationId='jr_kyoto';
const options=actions.candidates({position:{mode:'station',stationId,readyAt:at},context:{kind:'initial',arrivedAt:300},at,start:300,cap:2100,waitSeconds:60});
const hints=options.map(x=>x.hint),estimates=options.map(x=>({actionId:x.hint.actionId,stationId:x.hint.destination??stationId,readyAt:x.readyAt}));
const view=policyInput({teamId:'B',at,role:'hunter',ownPosition:{mode:'station',stationId,readyAt:at},
  publishedLocations:[],actionHints:hints,regionNotices:[{slot:at,teamId:'A',region:'group-b',observedAt:at}]},['west','east','group-a','group-b']);
const p02Choice=createP02(board.input,syntheticRegionConfig.regions).choose(view,estimates,42);
const p03Choice=createP03(board.input,syntheticRegionConfig.regions).choose(view,estimates,42);
assert.equal(p03Choice.actionId,'wait');
assert.notEqual(p02Choice.actionId,p03Choice.actionId);

const earlyConfig={...syntheticRegionConfig,publicationOffsets:[1],observationDelaySeconds:0};
const earlySettings={board,starts:{runner:'kh_demachiyanagi',hunters:['jr_kyoto','jr_osaka']},facilities:[],
  clock:{...clock,h0:371,T:300},K:8,Q:16,regionConfig:earlyConfig};
const earlyP02=createBoardMatch({...earlySettings,policyByRole:{runner:'P01',hunter:'P02'}});
const earlyP03=createBoardMatch({...earlySettings,policyByRole:{runner:'P01',hunter:'P03'}});
const earlyInput={teamCount:2,seed:42,encounter:'denied',safetyAt:2};
const p02First=earlyP02(earlyInput).result.boardInnings[0],p03First=earlyP03(earlyInput).result.boardInnings[0];
assert.deepEqual(p02First.regionNotices[0],p03First.regionNotices[0]);
assert.deepEqual(p02First.regionNotices[0],{slot:372,teamId:'A',region:'group-b',observedAt:372});
const hunterAction=inning=>inning.events.find(e=>e.at===372&&e.team==='B'&&e.kind==='action');
assert.ok(hunterAction(p02First).position.mode==='on-train');
assert.ok(hunterAction(p03First).position.mode==='waiting');

// A verified report receipt, safety stop, and region slot coincide. Safety
// wins the boundary and neither capture nor a new region frame is emitted.
const cutoffConfig={...syntheticRegionConfig,publicationOffsets:[1],observationDelaySeconds:0};
const cutoff=createBoardMatch({board,starts:{runner:'jr_kyoto',hunters:['jr_kyoto','jr_osaka']},facilities:['jr_kyoto'],
  clock,K:8,Q:16,policyByRole:{runner:'P01',hunter:'P01'},regionConfig:cutoffConfig});
const cutoffOutput=cutoff({teamCount:2,seed:42,encounter:'verified',safetyAt:1});
const firstInning=cutoffOutput.result.boardInnings[0];
assert.ok(firstInning.events.some(e=>e.kind==='synthetic-report'&&e.receipt===firstInning.start+1));
assert.ok(firstInning.events.some(e=>e.kind==='safety'&&e.at===firstInning.start+1));
assert.ok(!firstInning.events.some(e=>e.kind==='capture-receipt'));
assert.deepEqual(firstInning.regionNotices,[]);

assert.throws(()=>createDefaultBoardMatch({policyByRole:{runner:'P01',hunter:'P03'}}),TypeError);
assert.throws(()=>createDefaultBoardMatch({policyByRole:{runner:'P01',hunter:'P03'},regionConfig:{
  ...syntheticRegionConfig,regions:{...syntheticRegionConfig.regions,'overlap':[syntheticRegionConfig.regions['group-a'][0]]}
}}),TypeError);
console.log('59-station P03 region settings, replay, privacy, missing and freshness checks passed');
