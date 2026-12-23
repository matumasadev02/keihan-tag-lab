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

import {execFileSync,spawnSync} from 'node:child_process';
test('reject execution from another clean git worktree',()=>{
  const dir=mkdtempSync(join(tmpdir(),'h4-origin-'));
  const git=(...args)=>execFileSync('git',args,{cwd:dir});
  git('init','-q');
  git('-c','user.name=Test','-c','user.email=test@example.invalid','commit','-qm','empty','--allow-empty');
  const url=new URL('./h4-evidence-replay.mjs',import.meta.url);
  const child=spawnSync(process.execPath,['--input-type=module','-e',
    'import {auditSource} from '+JSON.stringify(url.href)+'; auditSource()'],{cwd:dir,encoding:'utf8'});
  assert.equal(child.status,1);
  assert.match(child.stderr,/wrong audit worktree/);
});
