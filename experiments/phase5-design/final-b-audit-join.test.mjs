import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {rehearseReceipt} from './phase5-final-b-analysis-gates.mjs';

test('only exact synthetic slots may reach the analysis',()=>{
  assert.throws(()=>rehearseReceipt({missing:[],abnormal:[],stored:[]}),/storage mismatch/);
});
test('audit, storage and analysis stay locked across recovery',()=>{
  execFileSync('python3',['-B','-m','unittest','test_final_b_audit_join'],
    {cwd:new URL('.',import.meta.url),stdio:'inherit'});
});
