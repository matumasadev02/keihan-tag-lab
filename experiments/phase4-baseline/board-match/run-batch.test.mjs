import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {createDefaultBoardMatch} from './run.mjs';
import {runBoardBatch} from './run-batch.mjs';

const scenarios=[
  {teamCount:3,seed:42,encounter:'denied'},
  {teamCount:2,seed:1,encounter:'verified',safetyAt:1},
  {teamCount:2,seed:2,encounter:'invalid'},
  {teamCount:2,seed:0,encounter:'unknown'},
];

const serial=await runBoardBatch(scenarios);
assert.deepEqual(serial.map(row=>row.index),[0,1,2,3]);
assert.deepEqual(serial.map(row=>row.kind),['result','result','execution-failed','result']);
assert.equal(serial[1].match.result.winner,null);
const run=createDefaultBoardMatch();
for(const index of [0,1,3])assert.deepEqual(serial[index].match,run(scenarios[index]));
for(const workers of [1,3])assert.deepEqual(await runBoardBatch(scenarios,{workers}),serial);
await assert.rejects(runBoardBatch(scenarios,{workers:9}),TypeError);
const preload="import {isMainThread,workerData} from 'node:worker_threads';"
  +"if(!isMainThread&&workerData.some(entry=>entry.index===0))process.exit(23);";
const entry=fileURLToPath(new URL('./run-batch.mjs',import.meta.url));
const child=spawnSync(process.execPath,['--import','data:text/javascript,'+encodeURIComponent(preload),entry,'2','2'],
  {encoding:'utf8',timeout:15000,maxBuffer:8*1024*1024});
assert.equal(child.status,1,child.stderr);
const failed=JSON.parse(child.stdout);
assert.deepEqual(failed.map(row=>row.kind),['worker-failed','result','worker-failed','result']);
assert.deepEqual(failed.filter(row=>row.kind==='result').map(row=>row.match),
  [run({teamCount:2,seed:1,encounter:'denied'}),run({teamCount:3,seed:1,encounter:'denied'})]);
const fromStdin=`
  import assert from 'node:assert/strict';
  import {runBoardBatch} from ${JSON.stringify(new URL('./run-batch.mjs',import.meta.url))};
  const scenarios=[{teamCount:2,seed:0,encounter:'verified'}];
  const serial=await runBoardBatch(scenarios);
  assert.equal(serial[0].kind,'result');
  assert.deepEqual(await runBoardBatch(scenarios,{workers:1}),serial);
`;
const inline=spawnSync(process.execPath,['--max-old-space-size=512','--input-type=module','-'],
  {input:fromStdin,encoding:'utf8',timeout:15000});
assert.equal(inline.status,0,inline.stderr);
console.log('59-station batch identity and worker failure checks passed');
