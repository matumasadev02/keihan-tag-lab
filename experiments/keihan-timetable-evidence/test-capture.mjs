import {capture,digest} from './capture.mjs';
import {readFileSync,existsSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';

const input=process.argv[2];
if (!input) throw new Error('Pass a synthetic six-page PDF with fixture page N on each page.');
const root=mkdtempSync(join(tmpdir(),'keihan-capture-'));
const out=join(root,'output');
try {
  const expected=digest(readFileSync(input));
  const opts={input,out,expected,source:'fixture',direction:'up'};
  assert.throws(()=>capture({...opts,expected:'0'.repeat(64)}),/SHA-256 mismatch/);
  assert.equal(existsSync(out),false);
  const m=capture(opts);
  assert.equal(m.sha256,expected);
  assert.equal(m.page,6);
  assert.equal(m.visualVersionVerified,false);
  assert.equal(m.individualTripsVerified,false);
  assert.match(readFileSync(join(out,'page6.txt'),'utf8'),/fixture page 6/);
  assert.doesNotMatch(readFileSync(join(out,'page6.txt'),'utf8'),/fixture page 5/);
  assert.equal(digest(readFileSync(join(out,'page6.png'))),m.artifacts['page6.png']);
  assert.throws(()=>capture(opts),/EEXIST/);
  console.log('3 checks passed: hash mismatch, same-source page 6 extraction/render and manifest, no overwrite');
} finally {
  rmSync(root,{recursive:true,force:true});
}
