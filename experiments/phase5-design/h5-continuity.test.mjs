import test from 'node:test';
import assert from 'node:assert/strict';
import {createBoardMatch} from '../../engine/phase4-baseline/board-match.mjs';
import {confirmedFrame,confirmRegionSlot} from '../../engine/phase4-baseline/region-evidence.mjs';
import {planGroups,settingsForCondition} from './phase5-b-pilot.mjs';

test('only fresh confirmation can release the region; neither outcome includes private fields',()=>{
  const scope={match:'m',inning:'i1',runner:'A',slot:60};
  const known={slot:60,teamId:'A',region:'west',observedAt:60};
  const unknown={...known,region:null,observedAt:null};
  const fresh=confirmRegionSlot(scope,[]);
  const pending=confirmRegionSlot(scope,[{occurredAt:60,receivedAt:61}]);
  assert.equal(pending,null);
  assert.deepEqual(confirmRegionSlot(scope,[{occurredAt:61}]),fresh);
  for(const secret of [{claim:false,destination:'a'},{claim:true,destination:'b'}]){
    const frame={...known,...secret};
    assert.deepEqual(confirmedFrame(scope,frame,fresh),known);
    for(const bad of [pending,undefined,...[{through:59},{receivedAt:61},{receivedAt:59},
      {match:'x'},{runner:'B'},{inning:'i2'},{issuer:'other'},{continuing:false},
      {verified:false},{verified:true},{extra:'untrusted'}].map(x=>({...fresh,...x}))]){
      assert.deepEqual(confirmedFrame(scope,frame,bad),unknown);
    }
    assert.deepEqual(confirmedFrame(scope,{...unknown,...secret},fresh),unknown);
  }
  assert.throws(()=>confirmedFrame(scope,{...known,slot:61},fresh));
});

const g=planGroups().find(g=>g.teamCount===3);
for(const condition of g.conditions.slice(0,2)){
  test(condition.hunterMode+' receives only an unknown frame during a hold',()=>{
    const settings=settingsForCondition(g,condition);
    settings.starts.hunters[0]=settings.starts.runner;
    settings.regionConfig.publicationOffsets=[1];
    const run=createBoardMatch(settings);
    const options={teamCount:3,seed:g.seed,researchControls:g.controls,
      encounter:'unknown',regionContinuity:true,safetyAt:1500};
    const {h4Trace,...plain}=run({...options,h4Trace:true});
    assert.deepEqual(plain,run(options));
    const t=h4Trace[0];
    assert.equal(t.records[0].payload.classification,'hold');
    assert.deepEqual(t.regionProofs,[null]);
    const masked={slot:t.start+1,teamId:t.runner,region:null,observedAt:null};
    assert.deepEqual(t.regionNotices,[masked]);
    const hunters=t.decisions.filter(d=>d.team!==t.runner&&d.at>=masked.slot);
    assert.equal(new Set(hunters.map(d=>d.team)).size,2);
    for(const d of hunters){
      assert.deepEqual(d.input.regionNotices,[masked]);
      if(condition.hunterMode==='belief'){
        assert.deepEqual(d.beliefAudit.choices[0].history,
          [{observedAt:masked.slot,publishedAt:masked.slot,stations:null}]);
      }
    }
    for(const overrides of [{safetyAt:1},{encounter:'verified'}]){
      const first=run({...options,...overrides,h4Trace:true}).h4Trace[0];
      assert.equal(first.terminalEvent.at,first.start+1);
      assert.deepEqual(first.regionNotices,[]);
      assert.deepEqual(first.regionProofs,[]);
    }
    assert.throws(()=>run({...options,seed:100062}),/development only/);
    assert.throws(()=>run({...options,regionContinuity:'yes'}),/development only/);
  });
}
