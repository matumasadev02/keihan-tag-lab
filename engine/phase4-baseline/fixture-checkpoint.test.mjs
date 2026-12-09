import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync,writeFileSync,readdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {resumeFixtureBatch} from './fixture-checkpoint.mjs';
import {runFixtureBatch,digest} from './fixture-run-output.mjs';
const directory=mkdtempSync(join(tmpdir(),'phase4-resume-'));
try{
 for(const teamCount of [2,3]){
  const input={codeVersion:'1a077145a3729103c110884a2f029b35ee4942fe',teamCount,seeds:[0,42,100],
    options:{encounter:'denied',missionByRunner:{A:{visitMission:true}}}};
  const full=runFixtureBatch(input);
  const first=resumeFixtureBatch(input,{directory,maxNew:1});
  assert.equal(first.kind,'partial');assert.equal(first.executed,1);assert.equal(first.reused,0);
  const root=join(directory,first.inputHash);
  writeFileSync(join(root,'run-2.json.tmp-interrupted'),'incomplete');
  const rest=resumeFixtureBatch(input,{directory});
  assert.equal(rest.kind,'complete');assert.equal(rest.reused,1);assert.equal(rest.executed,2);
  assert.deepEqual(rest.records,full.records);
  const replay=resumeFixtureBatch(input,{directory});
  assert.equal(replay.executed,0);assert.equal(replay.reused,3);
  const path=join(root,'run-0.json'),record=JSON.parse(readFileSync(path,'utf8'));
  record.internal.reason='changed';
  writeFileSync(path,JSON.stringify(record));
  assert.equal(resumeFixtureBatch(input,{directory}).reason,'checkpoint-conflict');
  // A conflict is not overwritten, even when additional work is requested.
  assert.equal(JSON.parse(readFileSync(path,'utf8')).internal.reason,'changed');
 }
 const bad={codeVersion:'1a077145a3729103c110884a2f029b35ee4942fe',teamCount:2,seeds:[9],options:{encounter:'not-valid'}};
 const failed=resumeFixtureBatch(bad,{directory});
 assert.equal(failed.kind,'partial');assert.equal(failed.failures.length,1);assert.equal(failed.records.length,0);
 const root=join(directory,failed.inputHash);
 assert.ok(readdirSync(root).some(x=>x.startsWith('failure-0-')));
 assert.equal(resumeFixtureBatch(bad,{directory}).reused,0);
}finally{rmSync(directory,{recursive:true,force:true});}
console.log('Fixture checkpoint and restart checks passed');
