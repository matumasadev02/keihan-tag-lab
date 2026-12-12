import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const dir=mkdtempSync(join(tmpdir(),'phase5-closed-loop-'));
try{
 const file=join(dir,'run.ipynb'),sha='a'.repeat(40);
 const args=['-B','notebooks/make_phase5_closed_loop_fairness.py','--commit',sha,'--out',file];
 const p=spawnSync('python3',args,{encoding:'utf8'});
 assert.equal(p.status,0,p.stderr);
 const n=JSON.parse(readFileSync(file,'utf8'));
 assert.equal(n.nbformat,4);assert.equal(n.nbformat_minor,5);
 assert.equal(new Set(n.cells.map(c=>c.id)).size,n.cells.length);
 assert.ok(n.cells.every(c=>/^[a-zA-Z0-9_-]{1,64}$/.test(c.id)));
 const code=n.cells.filter(c=>c.cell_type==='code');
 assert.equal(code.length,4);assert.ok(code[0].source.join('').includes(sha));
 assert.equal(code[1].source.join(''),readFileSync('notebooks/phase5_common.py','utf8'));
 assert.ok(code.every(c=>c.execution_count===null&&c.outputs.length===0));
 assert.notEqual(spawnSync('python3',args,{encoding:'utf8'}).status,0);
 assert.notEqual(spawnSync('python3',['-B','notebooks/make_phase5_closed_loop_fairness.py','--commit','main','--out',join(dir,'invalid.ipynb')]).status,0);
}finally{rmSync(dir,{recursive:true,force:true});}
console.log('CLOSED_LOOP_NOTEBOOK schema/IDs/pin/standalone syntax passed');
