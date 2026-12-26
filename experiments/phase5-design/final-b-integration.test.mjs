import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {capture,checkSettings,integratedContract} from './final-b-evidence.mjs';
import {pairedStatistics} from './phase5-final-b-analysis-gates.mjs';
import {planGroups,settingsForCondition} from './phase5-b-pilot.mjs';

test('frozen B comparison adds mandatory confirmation and no unlock',()=>{
  const c=integratedContract();
  assert.equal(c.contractHash,'1f0c6506282632f7aacd638ee4f7ca0ce9982bff03a664c62944327b41d491e3');
  assert(c.finalLocked&&!c.authorization&&c.scenario.regionContinuity&&c.settings.length===32);
  const id=planGroups('reserved')[0].id;
  assert.throws(()=>capture('final',id,''),/locked/);
  assert.throws(()=>capture('development',id,''),/development only/);
  assert.throws(()=>capture('safety',id,''),/development only/);
});
test('ordered numerical inputs only',()=>{
  const rows=planGroups('reserved').map(group=>({group,metrics:null}));
  assert.throws(()=>pairedStatistics(rows.slice(1)),/schedule/);
  assert.throws(()=>pairedStatistics(rows.toReversed()),/assignment/);
  rows[0].metrics=[null,null,null,{}];
  assert.throws(()=>pairedStatistics(rows),/metric range/);
});
test('protected store, interruption, incomplete receipt and scope',()=>{
  execFileSync('python3',['-B','-m','unittest','test_final_b_pipeline'],
    {cwd:new URL('.',import.meta.url),stdio:'inherit'});
});

test('prediction limit drift is rejected before scoring even on abnormal outcomes',()=>{
  const g=planGroups()[0],s=settingsForCondition(g,g.conditions[1]);
  s.researchLoop.predictionAuditMode=true;
  const manifest={...s,sourceHashes:s.board.sourceHashes,schedule:s.board.manifest,
    buffers:s.board.input.buffers,competitionStations:s.board.competitionStations,captureDelay:1,stationCount:59};
  checkSettings(manifest,s);
  manifest.researchLoop={...s.researchLoop,maxPredictionStates:1};
  assert.throws(()=>checkSettings(manifest,s),/researchLoop/);
});

import {createBoardMatch} from '../../engine/phase4-baseline/board-match.mjs';
test('ordinary engines cannot run either end of the B reservation',()=>{
  const groups=planGroups('reserved');
  for(const g of [groups[0],groups.at(-1)]){
    const s=settingsForCondition(g,g.conditions[0]);
    s.researchLoop.predictionAuditMode=true;
    const run=createBoardMatch(s);
    const opts={teamCount:g.teamCount,seed:g.seed,researchControls:g.controls,encounter:'verified'};
    assert.throws(()=>run(opts),/reserved B worker/);
    assert.throws(()=>run({...opts,h4Trace:true,regionContinuity:true}),/reserved B worker/);
  }
});

import {checkStart} from './final-b-worker.mjs';
test('recheck stop and ticket immediately before the start marker',()=>{
  const t={epoch:1000,origin:{commit:'a'.repeat(40)},binding:'b'.repeat(64),workers:4,maxSeconds:21600};
  const check=(now,stop=false)=>checkStart(t,t.origin,t.binding,now,stop);
  check(21399.99);
  for(const now of [999,21400,21401])assert.throws(()=>check(now),/closed/);
  assert.throws(()=>check(1001,true),/closed/);
  assert.throws(()=>checkStart(t,t.origin,'c'.repeat(64),1001,false));
});

import {tiedVisit,withoutAchievement} from './h4-mission-check.mjs';
test('a private visit coincident with contact cannot count as an achievement',()=>{
  const i={reason:'capture',terminal:10};
  const r={kind:'capture-report',occurredAt:10,receivedAt:11,payload:{classification:'eligible',stationId:'x'}};
  const check=(record,start=1,end=20)=>tiedVisit(i,{records:[record],terminalEvent:{at:11}},['x'],start,end);
  assert(check(r));
  assert.equal(withoutAchievement(20,10,'capture').status,'expired');
  assert(!check(r,10));
  assert(!check(r,1,10));
  assert(!check({...r,receivedAt:10}));
  assert(!check({...r,payload:{...r.payload,stationId:'y'}}));
  assert(!check({...r,payload:{...r.payload,classification:'hold'}}));
});
