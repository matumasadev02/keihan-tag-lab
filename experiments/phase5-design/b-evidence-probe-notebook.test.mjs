import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const generator=fileURLToPath(new URL('../../notebooks/make_phase5_b_evidence_probe.py',import.meta.url));
test('three distinct locked development notebook stages compile',()=>{
 const dir=mkdtempSync(join(tmpdir(),'b-evidence-nb-'));
 try{
   for(const stage of ['first','resume','verify']){
     const out=join(dir,stage+'.ipynb');
     const args=[generator,'--commit','a'.repeat(40),'--name','phase5-b-evidence-probe-test','--stage',stage,'--out',out];
     execFileSync('python3',args);
     const notebook=JSON.parse(readFileSync(out,'utf8'));
     assert.equal(notebook.cells.length,3);
     assert.match(notebook.cells[0].source.join(''),new RegExp("STAGE = '"+stage+"'"));
     const source=notebook.cells[2].source.join('');
     assert.match(source,/development-reference-2-100054/);
     assert.match(source,/development-reference-3-100054/);
     assert.match(source,/writer_lock\(reports\)/);
     assert.match(source,/shutil\.copyfile/);
     assert.match(source,/audit_b_development_evidence\.py/);
     assert.doesNotMatch(source,/reserved-|2000[0-9][0-9]/);
     execFileSync('python3',['-c','import json,sys; n=json.load(open(sys.argv[1])); [compile("".join(c["source"]), "notebook", "exec") for c in n["cells"]]',out]);
     assert.throws(()=>execFileSync('python3',args,{stdio:'pipe'}));
   }
   assert.throws(()=>execFileSync('python3',[generator,'--commit','main','--name','phase5-b-evidence-probe-test','--stage','first','--out',join(dir,'bad.ipynb')],{stdio:'pipe'}));
 }finally{rmSync(dir,{recursive:true,force:true});}
});
