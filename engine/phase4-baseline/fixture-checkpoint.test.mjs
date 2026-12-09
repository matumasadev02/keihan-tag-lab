import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync,writeFileSync,readdirSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {resumeFixtureBatch,resumeFixtureBatchParallel} from './fixture-checkpoint.mjs';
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
 const parallelDir=join(directory,'parallel');
 for(const teamCount of [2,3]){
  const input={codeVersion:'1a077145a3729103c110884a2f029b35ee4942fe',teamCount,seeds:[0,42,100,123,456],
    options:{encounter:'unknown'}};
  const first=await resumeFixtureBatchParallel(input,{directory:parallelDir,maxNew:2,workers:2});
  assert.equal(first.kind,'partial');assert.equal(first.executed,2);assert.equal(first.reused,0);
  const preview=await resumeFixtureBatchParallel(input,{directory:parallelDir,maxNew:0});
  assert.deepEqual(preview.records,first.records);assert.equal(preview.executed,0);
  const rest=await resumeFixtureBatchParallel(input,{directory:parallelDir,workers:3});
  assert.equal(rest.kind,'complete');assert.equal(rest.executed,3);assert.equal(rest.reused,2);
  assert.deepEqual(rest.failures,[]);
  assert.deepEqual(rest.records,runFixtureBatch(input).records);
  assert.equal(resumeFixtureBatch(input,{directory:parallelDir}).reused,5);
 }
 const bad={codeVersion:'1a077145a3729103c110884a2f029b35ee4942fe',teamCount:2,seeds:[9],options:{encounter:'not-valid'}};
 const failed=resumeFixtureBatch(bad,{directory});
 assert.equal(failed.kind,'partial');assert.equal(failed.failures.length,1);assert.equal(failed.records.length,0);
 const root=join(directory,failed.inputHash);
 assert.ok(readdirSync(root).some(x=>x.startsWith('failure-0-')));
 assert.equal(resumeFixtureBatch(bad,{directory}).reused,0);
 const parallelFailed=await resumeFixtureBatchParallel(bad,{directory:parallelDir});
 assert.deepEqual(parallelFailed.failures,failed.failures);
 assert.equal(parallelFailed.executed,0);
 const overlapDir=join(directory,'overlap');
 const overlapInput={...bad,seeds:[9,10,11],options:{encounter:'denied'}};
 const pending=resumeFixtureBatchParallel(overlapInput,{directory:overlapDir});
 assert.equal(resumeFixtureBatch(overlapInput,{directory:overlapDir}).reason,'checkpoint-in-use');
 const overlap=await resumeFixtureBatchParallel(overlapInput,{directory:overlapDir+'/.'});
 assert.equal(overlap.reason,'checkpoint-in-use');
 const completed=await pending;
 assert.equal(completed.kind,'complete');assert.deepEqual(completed.failures,[]);
 const afterOverlap=await resumeFixtureBatchParallel(overlapInput,{directory:overlapDir});
 assert.equal(afterOverlap.reused,3);assert.equal(afterOverlap.executed,0);
 assert.equal(readdirSync(join(overlapDir,completed.inputHash)).filter(f=>f.startsWith('failure-')).length,0);
 // Exit one worker before it can report. The other assignment remains usable.
 const crashDir=join(directory,'worker-exit');
 const crashInput={...bad,seeds:[9,10,11],options:{encounter:'denied'}};
 const preload="import {isMainThread,workerData} from 'node:worker_threads';"
   +"if(!isMainThread&&workerData.indices.includes(0))process.exit(23);";
 const entry=`import {resumeFixtureBatchParallel} from ${JSON.stringify(new URL('./fixture-checkpoint.mjs',import.meta.url))};
 console.log(JSON.stringify(await resumeFixtureBatchParallel(${JSON.stringify(crashInput)},
   {directory:${JSON.stringify(crashDir)},workers:2})));`;
 const entryPath=join(directory,'worker-exit.mjs');
 writeFileSync(entryPath,entry);
 const child=spawnSync(process.execPath,['--import','data:text/javascript,'+encodeURIComponent(preload),
   entryPath],{encoding:'utf8',timeout:10000});
 assert.equal(child.status,0,child.stderr);
 const crashed=JSON.parse(child.stdout);
 assert.equal(crashed.kind,'partial');assert.equal(crashed.executed,1);
 assert.deepEqual(crashed.failures.map(f=>[f.index,f.status]),[[0,'worker-failed'],[2,'worker-failed']]);
 const resumed=await resumeFixtureBatchParallel(crashInput,{directory:crashDir,workers:2});
 assert.equal(resumed.reused,1);assert.equal(resumed.executed,2);
 assert.deepEqual(resumed.records,runFixtureBatch(crashInput).records);
}finally{rmSync(directory,{recursive:true,force:true});}
console.log('Fixture checkpoint and restart checks passed');
