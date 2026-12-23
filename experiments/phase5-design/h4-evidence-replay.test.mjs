import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtempSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {replayEvidence} from './h4-evidence-replay.mjs';

test('reject non-development IDs before reading any source',()=>{
  for(const id of ['reserved-reference-2-200000','../development-reference-2-100054'])
    assert.throws(()=>replayEvidence('',id,'a'.repeat(40),''),/development group/);
});
test('reject changed bytes before parsing',()=>{
  const dir=mkdtempSync(join(tmpdir(),'h4-replay-'));
  const id='development-reference-2-100054';
  writeFileSync(join(dir,id+'.json'),'invalid');
  assert.throws(()=>replayEvidence(dir,id,'a'.repeat(40),'b'.repeat(64)),/receipt mismatch/);
});
