import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const dir=mkdtempSync(join(tmpdir(),'phase5-drive-probe-'));
try{
 const sha='a'.repeat(40),script='notebooks/make_phase5_drive_resume_probe.py';
 for(const stage of ['first','resume','verify']){
   const out=join(dir,stage+'.ipynb'),args=['-B',script,'--commit',sha,'--name','phase5-drive-probe-test','--stage',stage,'--out',out];
   const r=spawnSync('python3',args,{encoding:'utf8'});assert.equal(r.status,0,r.stderr);
   const n=JSON.parse(readFileSync(out,'utf8'));assert.equal(n.nbformat_minor,5);
   assert.equal(n.cells.length,3);assert.ok(n.cells[0].source.join('').includes("STAGE = '"+stage+"'"));
   assert.equal(n.cells[1].source.join(''),readFileSync('notebooks/phase5_common.py','utf8'));
   assert.notEqual(spawnSync('python3',args,{encoding:'utf8'}).status,0);
 }
 const r=spawnSync('python3',['-B',script,'--commit',sha,'--name','phase5-closed-loop-fairness-v1','--stage','first','--out',join(dir,'bad.ipynb')]);
 assert.notEqual(r.status,0);
}finally{rmSync(dir,{recursive:true,force:true});}
console.log('DRIVE_RESUME_PROBE notebook generation passed');
