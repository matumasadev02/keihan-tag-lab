import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {capture,integratedContract} from './final-b-evidence.mjs';
import {pairedStatistics} from './phase5-final-b-analysis-gates.mjs';
import {planGroups} from './phase5-b-pilot.mjs';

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
