// One claim, one planned group, no caller-provided match settings.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {existsSync,lstatSync,mkdirSync,readFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {planGroups} from './phase5-b-pilot.mjs';
import {auditSource} from './h4-evidence-replay.mjs';
import {integratedContract,recordGroup} from './final-b-evidence.mjs';

const clock='1f0c6506282632f7aacd638ee4f7ca0ce9982bff03a664c62944327b41d491e3';
const schedule='b86cf7eadb25d4892e60268f4f248660624fcab3a76b384792e15c330a8332b9';
function privateDir(dir){
  const stat=lstatSync(dir);
  assert(stat.isDirectory()&&stat.uid===process.getuid()&&!(stat.mode&0o077));
}
export function checkStart(start,origin,binding,now,stopped){
  const {epoch}=start;
  assert.deepEqual(start,{epoch,origin,binding,workers:4,maxSeconds:21600});
  assert(!stopped&&Number.isFinite(epoch)&&now>=epoch&&now-epoch<20400,'start window closed');
}
function start(){
  assert.equal(process.argv.length,5);
  const [id,binding,commit]=process.argv.slice(2);
  const group=planGroups('reserved').find(g=>g.id===id);
  assert(group);
  const base=resolve(import.meta.dirname,'../../../keihan-b-1f0c6506');
  const store=join(base,'store');
  for(const dir of [base,store,join(base,'started'),join(store,id+'.lock')])privateDir(dir);
  assert(!existsSync(join(store,id+'.gz')));
  const raw=readFileSync(join(store,'run.json'));
  assert.equal(createHash('sha256').update(raw).digest('hex'),binding);
  const origin=auditSource(),contract=integratedContract();
  assert.equal(contract.contractHash,clock);
  assert.equal(origin.commit,commit);
  assert.deepEqual(JSON.parse(raw),{schema:'phase5-b-private-run-v1',mode:'final',synthetic:false,
    metadata:{origin,contract},schedule,authorization:false,decision:'hold',finalLocked:true});
  const ticket=JSON.parse(readFileSync(join(base,'start.json'),'utf8'));
  checkStart(ticket,origin,binding,Date.now()/1000,existsSync(join(base,'STOP')));
  mkdirSync(join(base,'started',id),{mode:0o700});
  return recordGroup(group,'final',binding);
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{process.stdout.write(JSON.stringify(start()));}
  catch(error){
    console.error('B worker stopped. Preserve the claim.',error.name,error.stack?.split('\n').find(s=>s.startsWith('    at ')));
    process.exitCode=1;
  }
}
