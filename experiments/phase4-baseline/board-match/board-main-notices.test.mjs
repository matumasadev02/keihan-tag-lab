import assert from 'node:assert/strict';
import {loadBoardInput} from '../../../engine/phase4-baseline/board-input.mjs';
import {createBoardMatch} from '../../../engine/phase4-baseline/board-match.mjs';
import {policyInput} from '../../../engine/phase4-baseline/contract.mjs';
import {clock,competitionStations,scheduleOptions,starts,facilities} from './run.mjs';
const board=loadBoardInput({scheduleOptions,competitionStations});
const [from,to]=[starts.runner,starts.hunters[0]];
const trips=[300,2450,4600].map(start=>({tripId:'visit-'+start,serviceId:'visit',stops:[
  {stationId:from,platformId:'p',arrival:start,departure:start,canBoard:true,canAlight:false},
  {stationId:to,platformId:'p',arrival:start+20,departure:start+20,canBoard:false,canAlight:true}
]}));
const settings={board:{...board,input:{...board.input,trips,walks:[]}},clock,starts,facilities,K:8,Q:16,
  policyByRole:{runner:'P04',hunter:'P01'},mainMission:{stationId:to,sampleOffset:20,deadlineOffset:30}};
const run=createBoardMatch({...settings,mainNoticeOffsets:[30,60]});
const baseline=createBoardMatch(settings);
for(const teamCount of [2,3]){
  const scenario={teamCount,seed:42,encounter:'denied'};
  const achieved=run(scenario),unknown=run({...scenario,visitVerified:false});
  assert.equal(achieved.result.kind,'normal');
  assert.equal(unknown.result.kind,'normal');
  assert.deepEqual(achieved.manifest.mainNoticeOffsets,[30,60]);
  for(const [match,status] of [[achieved,'achieved'],[unknown,'pending']]){
    for(const inn of match.result.boardInnings){
      assert.deepEqual(inn.mainNotices.map(n=>n.tick),[inn.start+30,inn.start+60]);
      for(const n of inn.mainNotices){
        assert.deepEqual(n.recipients,inn.hunters);
        assert.equal(n.status,status);
        assert.deepEqual(n.attributes,[]);
        assert.deepEqual(Object.keys(n).sort(),['attributes','main','publicPhase','recipients','safetyNotice','status','tick']);
        assert.equal(n.main.deadline,inn.start+30);
        const {recipients,...notice}=n;
        for(const teamId of recipients)assert.doesNotThrow(()=>policyInput({teamId,at:n.tick,role:'hunter',ownPosition:{mode:'station',stationId:to,readyAt:n.tick},publishedLocations:[],actionHints:[],mainNotices:[notice]}));
      }
    }
  }
  assert.deepEqual(run(scenario),achieved);
  assert.deepEqual(baseline(scenario).result.boardInnings.map(i=>i.events),achieved.result.boardInnings.map(i=>i.events));
  assert.ok(baseline(scenario).result.boardInnings.every(i=>!Object.hasOwn(i,'mainNotices')));
  const stopped=run({...scenario,safetyAt:30});
  assert.deepEqual(stopped.result.boardInnings[0].mainNotices,[]);
  const captured=run({...scenario,encounter:'verified'});
  assert.ok(captured.result.boardInnings[0].events.at(-1).at<captured.result.boardInnings[0].start+30);
  assert.deepEqual(captured.result.boardInnings[0].mainNotices,[]);
  const held=createBoardMatch({...settings,starts:{runner:to,hunters:[to,to]},mainNoticeOffsets:[30,60]})({...scenario,encounter:'unknown'});
  assert.equal(held.result.kind,'review-required');
  assert.deepEqual(held.result.boardInnings[0].mainNotices,[]);
}
for(const mainNoticeOffsets of [[29],[1800],[60,30],[]])assert.throws(()=>createBoardMatch({...settings,mainNoticeOffsets}),TypeError);
assert.throws(()=>createBoardMatch({...settings,mainMission:null,mainNoticeOffsets:[30]}),TypeError);
console.log('59-station fixed main notice schedule, recipients, pending, cutoff and replay checks passed');
