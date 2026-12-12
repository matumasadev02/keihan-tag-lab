import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const d=mkdtempSync(join(tmpdir(),'phase5-b-notebook-'));
try{
 const script='notebooks/make_phase5_b_pilot.py',out=join(d,'pilot.ipynb'),sha='a'.repeat(40);
 const args=['-B',script,'--commit',sha,'--name','phase5-b-pilot-test','--out',out];
 const r=spawnSync('python3',args,{encoding:'utf8'});assert.equal(r.status,0,r.stderr);
 const n=JSON.parse(readFileSync(out,'utf8'));assert.equal(n.nbformat_minor,5);assert.equal(n.cells.length,3);
 assert.ok(n.cells[0].source.join('').includes(sha));assert.equal(n.cells[1].source.join(''),readFileSync('notebooks/phase5_common.py','utf8'));
 assert.notEqual(spawnSync('python3',args,{encoding:'utf8'}).status,0);
 assert.notEqual(spawnSync('python3',['-B',script,'--commit',sha,'--name','phase5-closed-loop-fairness-v1','--out',join(d,'bad.ipynb')]).status,0);
}finally{rmSync(d,{recursive:true,force:true});}
console.log('PHASE5_B_NOTEBOOK generation passed');
