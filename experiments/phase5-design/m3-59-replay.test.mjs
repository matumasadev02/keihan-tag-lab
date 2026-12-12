import assert from 'node:assert/strict';
import {plan,compareInput} from './m3-59-replay.mjs';
import {first59Settings} from './first-59-integrated.mjs';
import {createBoardMatch} from '../../engine/phase4-baseline/board-match.mjs';
assert.equal(plan.finalLocked,true);assert.equal(plan.seed,100054);
// Reuse the established positive 600-second fixture in long-window-mission.test.mjs.
// A stay-at-start candidate without an authorized observation is not assumed feasible.
const {base:s,researchLoop:c,p}=first59Settings();
assert.equal(s.board.input.stations.length,59);
const match=createBoardMatch({...s,regionConfig:{...s.regionConfig,publicationOffsets:[1,60,900,1200,1740],observationDelaySeconds:0},
 researchLoop:{...c,missionMode:'fixed',issueOffset:1,deadlineOffset:31,noticeOffset:60}})(p.scenario).result;
assert.equal(match.kind,'normal');
const i=match.boardInnings[0],start=i.start,at=start+1;
const input={board:s.board,at,start,deadline:at+600,cap:start+s.clock.T,slot:0,seed:42,method:'M2a',weights:c.weights,targetDifficulty:500,
 initialStations:c.initialStations,inningId:i.inning,runner:i.runner,regions:s.regionConfig.regions,
 frames:i.regionNotices.filter(f=>f.slot<=at).map(frame=>({inningId:i.inning,frame})),pois:[],
 templates:s.board.input.stations.filter(id=>id!==s.starts.runner).map(id=>({id:'visit-'+id,kind:'visit-any',stationIds:[id]})),
 waitSeconds:s.clock.waitSeconds,maxStations:59,strictInterior:true,eventMode:true,longVisitMode:true,optimize:true,includeDiagnostics:true,maxMetricNodes:10000,maxTotalNodes:10000,maxTotalSets:10000};
const x=compareInput(input);
assert.equal(x.rows.length,6);
assert.equal(x.control.internalStatus,'proposed');
assert.ok(x.control.publicOutput.proposal);
assert.equal(x.rows.find(r=>r.case==='empty').publicOutput.proposal,null);
assert.equal(x.rows.find(r=>r.case==='invalid').replayStatus,'invalid');
assert.equal(x.rows.find(r=>r.case==='unavailable').replayStatus,'unavailable');
const none=compareInput({...input,templates:[]});
assert.equal(none.control.publicOutput.proposal,null);
assert.ok(none.rows.every(r=>r.publicOutput.proposal===null));
console.log('M3_59 public history replay positive and empty-catalogue smoke passed');
