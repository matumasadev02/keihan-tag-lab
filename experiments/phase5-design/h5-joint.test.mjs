import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {checkIndex,verifyBytes} from './h5-joint.mjs';
import {planGroups} from './phase5-b-pilot.mjs';

const hash=x=>createHash('sha256').update(x).digest('hex');

test('development-only inventory binds plan order, digest and directory',t=>{
  const root=mkdtempSync(join(tmpdir(),'joint-'));
  t.after(()=>rmSync(root,{recursive:true}));
  const rows=planGroups().map(({id})=>({id,sha256:hash(id),bytes:1}));
  for(const {id} of rows)writeFileSync(join(root,id+'.json.gz'),'x');
  writeFileSync(join(root,'origin.json'),'{}');
  const check=(values,digest)=>{
    const data=Buffer.from(values.map(r=>JSON.stringify(r)+'\n').join(''));
    return checkIndex(root,data,digest??hash(data));
  };
  assert.deepEqual(check(rows),rows);
  assert.throws(()=>check(rows,hash('different')));
  assert.throws(()=>check(rows.slice(1)));
  assert.throws(()=>check(rows.toReversed()));
  assert.throws(()=>check(rows.with(0,rows[1])));
  assert.throws(()=>check(rows.with(0,{...rows[0],sha256:rows[1].sha256})));
  assert.throws(()=>check(rows.with(0,{...rows[0],authorization:true})));
  writeFileSync(join(root,'partial.tmp'),'x');
  assert.throws(()=>check(rows));
  assert.throws(()=>verifyBytes(Buffer.alloc(0),'reserved-reference-2-200000',{},hash('')),/development only/);
});

test('joint audit binds decisions to stops and keeps pending observations open',()=>{
  execFileSync('python3',['-B','-m','unittest','test_audit_h5_joint'],
    {cwd:new URL('.',import.meta.url),stdio:'inherit'});
});
