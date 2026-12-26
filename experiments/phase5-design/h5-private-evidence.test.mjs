import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync,chmodSync,statSync,symlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
import {privateRoot,publish,selectWitness} from './h5-private-evidence.mjs';

test('private owner directory outside repository, no overwrite',t=>{
  const root=mkdtempSync(join(tmpdir(),'h5-test-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const file=join(privateRoot(root,resolve('.')),'private');
  publish(file,'first');
  assert.equal(statSync(file).mode&0o077,0);
  assert.throws(()=>publish(file,'second'));
  assert.equal(readFileSync(file,'utf8'),'first');
  assert.throws(()=>privateRoot(root,root));
  symlinkSync(root,join(root,'link'));
  assert.throws(()=>privateRoot(join(root,'link'),resolve('.')));
  chmodSync(root,0o755);
  assert.throws(()=>privateRoot(root,resolve('.')));
});
test('store only the decision witness and the exact objective fields',()=>{
  const one={kind:'fixed-station-visit',stationId:'a',sampleAt:60};
  const two={kind:'research-station-choice',stationIds:['a','b'],sampleAt:60};
  const project=objective=>selectWitness({records:['private'],decisions:[{objective,secret:true}]});
  for(const obj of [one,two]){
    const w=project(obj);
    assert(!Object.hasOwn(w,'records'));
    assert(!Object.hasOwn(w.decisions[0],'secret'));
    assert.deepEqual(w.decisions[0].objective,obj);
    assert.throws(()=>project({...obj,secret:true}));
    assert.throws(()=>project({...obj,kind:'other'}));
  }
  assert.throws(()=>project({...two,stationIds:['a']}));
});
test('no reserved or unknown group is accepted and errors omit identifiers',()=>{
  for(const id of ['reserved-reference-2-200000','unknown']){
    assert.throws(()=>execFileSync(process.execPath,['h5-private-evidence.mjs','save','unused','unused',id],
      {cwd:new URL('.',import.meta.url),stdio:'pipe'}),e=>e.status===1&&e.stdout.length===0&&
        String(e.stderr).trim()==='Private development evidence failed. Do not use partial results.');
  }
});
test('Python verifier enforces private inventory and notice boundaries',()=>{
  execFileSync('python3',['-B','-m','unittest','test_private_decisions'],
    {cwd:new URL('.',import.meta.url),stdio:'inherit'});
});
