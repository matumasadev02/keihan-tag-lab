import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const script=fileURLToPath(new URL('../../notebooks/test_phase5_common.py',import.meta.url));
const r=spawnSync('python3',['-B',script],{encoding:'utf8'});
assert.equal(r.status,0,r.error?.message??r.stderr);
console.log(r.stdout);
console.log(r.stderr);
console.log('PHASE5_NOTEBOOK_ORCHESTRATION offline Python tests passed');
