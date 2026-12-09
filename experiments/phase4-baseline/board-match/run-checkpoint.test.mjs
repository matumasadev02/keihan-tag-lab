import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,readFileSync,readdirSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {defaultBoardScenarios,runBoardBatch} from './run-batch.mjs';
import {resumeBoardBatch} from './run-checkpoint.mjs';

const directory=mkdtempSync(join(tmpdir(),'p01-board-resume-'));
const codeVersion='b2c05a0a02e70fc95cfcf506945913988371cd8a';
const input={codeVersion,scenarios:defaultBoardScenarios(5)};
try{
  const serial=await runBoardBatch(input.scenarios);
  const pending=resumeBoardBatch(input,{directory,maxNew:3,workers:2});
  const overlap=await resumeBoardBatch(input,{directory:directory+'/.',workers:3});
  assert.equal(overlap.reason,'checkpoint-in-use');
  const first=await pending;
  assert.equal(first.kind,'partial');
  assert.equal(first.executed,3);
  assert.equal(first.reused,0);
  const root=join(directory,first.inputHash);
  writeFileSync(join(root,'run-4.json.tmp-interrupted'),'incomplete');
  const resumed=await resumeBoardBatch(input,{directory,workers:3});
  assert.equal(resumed.kind,'complete');
  assert.equal(resumed.reused,3);
  assert.equal(resumed.executed,7);
  assert.equal(JSON.stringify(resumed.rows),JSON.stringify(serial));
  const replay=await resumeBoardBatch(input,{directory});
  assert.equal(replay.executed,0);
  assert.equal(replay.reused,10);
  assert.equal(JSON.stringify(replay.rows),JSON.stringify(serial));

  const path=join(root,'run-0.json');
  const record=JSON.parse(readFileSync(path,'utf8'));
  const changed=JSON.stringify({...record,output:'null'});
  writeFileSync(path,changed);
  const conflict=await resumeBoardBatch(input,{directory});
  assert.equal(conflict.reason,'checkpoint-conflict');
  assert.equal(conflict.index,0);
  assert.equal(readFileSync(path,'utf8'),changed);

  const bad={codeVersion,scenarios:[{teamCount:2,seed:9,encounter:'invalid'},input.scenarios[0]]};
  for(const workers of [2,0]){
    const failed=await resumeBoardBatch(bad,{directory,workers});
    assert.equal(failed.kind,'partial');
    assert.equal(failed.failures[0].status,'execution-failed');
    assert.equal(failed.failures[0].index,0);
    assert.equal(failed.rows[0].index,1);
  }

  const exitDir=join(directory,'exit');
  const preload="import {isMainThread,workerData} from 'node:worker_threads';"
    +"if(!isMainThread&&workerData.some(entry=>entry.index===0))process.exit(23);";
  const entry=fileURLToPath(new URL('./run-checkpoint.mjs',import.meta.url));
  const child=spawnSync(process.execPath,['--import','data:text/javascript,'+encodeURIComponent(preload),
    entry,exitDir,'2','2'],{encoding:'utf8',timeout:15000,maxBuffer:8*1024*1024});
  assert.equal(child.status,1,child.stderr);
  const crashed=JSON.parse(child.stdout);
  assert.equal(crashed.kind,'partial');
  assert.equal(crashed.executed,2);
  assert.deepEqual(crashed.failures.map(f=>[f.index,f.status]),[[0,'worker-failed'],[2,'worker-failed']]);
  assert.equal(readdirSync(join(exitDir,crashed.inputHash)).filter(f=>f.startsWith('failure-')).length,2);
  const scenarios=defaultBoardScenarios(2);
  const recovered=await resumeBoardBatch({codeVersion:crashed.config.codeVersion,scenarios},{directory:exitDir,workers:2});
  assert.equal(recovered.reused,2);
  assert.equal(recovered.executed,2);
  assert.equal(JSON.stringify(recovered.rows),JSON.stringify(await runBoardBatch(scenarios)));
}finally{rmSync(directory,{recursive:true,force:true});}
console.log('59-station checkpoint reuse, conflicts and worker recovery checks passed');
