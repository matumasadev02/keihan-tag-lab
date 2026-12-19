import test from 'node:test';
import assert from 'node:assert/strict';
import {createBoardMatch} from '../../engine/phase4-baseline/board-match.mjs';
import {planGroups,settingsForCondition} from './phase5-b-pilot.mjs';

function check(trace,board){
  assert.equal(trace.inning,board.inning);
  assert.deepEqual(trace.records,board.records);
  assert.deepEqual(trace.mainNotices,board.mainNotices);
  assert.deepEqual(trace.terminalEvent,board.events.at(-1));
  const actions=board.events.filter(e=>e.kind==='action');
  assert.equal(trace.decisions.length,actions.length);
  const last=new Map();
  for(const [j,d] of trace.decisions.entries()){
    const {at,team,actionId}=actions[j];
    assert.deepEqual([d.at,d.team,d.actionId],[at,team,actionId]);
    assert(d.legalIds.includes(actionId)&&d.allowedIds.includes(actionId));
    assert.deepEqual(d.input.actionHints.map(h=>h.actionId),d.legalIds);
    assert.equal(d.input.teamId,team);
    assert.equal(d.input.at,at);
    assert(at<trace.terminalEvent.at);
    if(last.has(team))assert.equal(d.rngBefore,last.get(team));
    last.set(team,d.rngAfter);
    if(team===trace.runner)assert.equal(d.regionPrefix,0);
    else {
      assert.equal(d.hunterPrefix,0);
      assert.equal(d.objective,null);
      assert.deepEqual(d.input.regionNotices,trace.regionNotices.slice(0,d.regionPrefix).slice(-1));
    }
  }
}
for(const teamCount of [2,3]){
  const group=planGroups().find(g=>g.teamCount===teamCount);
  const scenario={teamCount,seed:group.seed,encounter:'verified',researchControls:group.controls};
  for(const condition of group.conditions)test('H4 '+teamCount+' '+JSON.stringify(condition),()=>{
    const run=createBoardMatch(settingsForCondition(group,condition));
    const plain=run(scenario);
    const {h4Trace,...actual}=run({...scenario,h4Trace:true});
    assert.deepEqual(actual,plain);
    assert.equal(h4Trace.length,teamCount);
    h4Trace.forEach((trace,i)=>check(trace,plain.result.boardInnings[i]));
    const changed=structuredClone(h4Trace[0]);
    changed.decisions[0].legalIds=[];
    assert.throws(()=>check(changed,plain.result.boardInnings[0]));
  });
  test('H4 safety '+teamCount,()=>{
    const run=createBoardMatch(settingsForCondition(group,group.conditions[0]));
    assert.throws(()=>run({...scenario,seed:100053,h4Trace:true}),/development only/);
    const {h4Trace}=run({...scenario,safetyAt:0,h4Trace:true});
    assert.equal(h4Trace[0].terminalEvent.kind,'safety');
    assert.deepEqual(h4Trace[0].decisions,[]);
    assert.deepEqual(h4Trace[0].mainNotices,[]);
  });
}
