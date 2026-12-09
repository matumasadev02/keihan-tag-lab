import {pathToFileURL} from 'node:url';
import {Worker,isMainThread} from 'node:worker_threads';
import {createDefaultBoardMatch} from './run.mjs';

export function runChunk(entries,onChunk){
  const run=createDefaultBoardMatch();
  return entries.map(({index,scenario})=>{
    let row;
    try{row={index,kind:'result',match:run(scenario)};}
    catch(error){row={index,kind:'execution-failed',scenario,errorType:error instanceof Error?error.name:'unknown'};}
    onChunk?.([row]);
    return row;
  });
}

// A module bootstrap also works when the caller started Node with --input-type.
const workerEntry=new URL('data:text/javascript,'+encodeURIComponent(`
  import {parentPort,workerData} from 'node:worker_threads';
  import {runChunk} from ${JSON.stringify(import.meta.url)};
  parentPort.postMessage(runChunk(workerData));
`));

async function runWorker(entries){
  try{
    return await new Promise((resolve,reject)=>{
      const worker=new Worker(workerEntry,{workerData:entries});
      let rows=null;
      worker.once('message',message=>{rows=message;});
      worker.once('error',reject);
      worker.once('exit',code=>{
        if(code!==0||!Array.isArray(rows)||rows.length!==entries.length||
          rows.some((row,i)=>row?.index!==entries[i].index)){
          reject(new Error('incomplete board match worker output'));
          return;
        }
        resolve(rows);
      });
    });
  }catch(error){
    const errorType=error instanceof Error?error.name:'unknown';
    return entries.map(({index,scenario})=>({index,kind:'worker-failed',scenario,errorType}));
  }
}

// One immutable synthetic timetable per process, shared across its assignments.
// The output order depends only on the input order.
export async function runBoardEntries(entries,{workers=0,onChunk}={}){
  if(!Number.isInteger(workers)||workers<0||workers>8)throw new TypeError('board batch workers');
  if(entries.length===0)return [];
  if(workers===0)return runChunk(entries,onChunk);
  const chunks=Array.from({length:Math.min(workers,entries.length)},()=>[]);
  entries.forEach((entry,i)=>chunks[i%chunks.length].push(entry));
  const results=await Promise.all(chunks.map(async chunk=>{
    const rows=await runWorker(chunk);
    onChunk?.(rows);
    return rows;
  }));
  return results.flat().sort((a,b)=>a.index-b.index);
}

export async function runBoardBatch(scenarios,options){
  if(!Array.isArray(scenarios)||scenarios.length<1||scenarios.length>100)
    throw new TypeError('board batch options');
  return runBoardEntries(Array.from(scenarios,(scenario,index)=>({index,scenario})),options);
}

export function defaultBoardScenarios(count){
  if(!Number.isInteger(count)||count<1||count>50)throw new TypeError('board batch seed count');
  const encounters=['verified','denied','unknown','verified','denied'];
  return [2,3].flatMap(teamCount=>Array.from({length:count},(_,seed)=>({
    teamCount,seed,encounter:encounters[seed%encounters.length]
  })));
}

const isEntry=process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href;
if(isEntry&&isMainThread){
  const [workers='0',seedsPerTeam='5',...extra]=process.argv.slice(2);
  const count=Number(seedsPerTeam);
  if(extra.length||!/^[0-8]$/.test(workers)||!/^\d+$/.test(seedsPerTeam)||count<1||count>50)
    throw new TypeError('usage: node run-batch.mjs [workers 0-8] [seeds per team 1-50]');
  const rows=await runBoardBatch(defaultBoardScenarios(count),{workers:Number(workers)});
  console.log(JSON.stringify(rows));
  if(rows.some(row=>row.kind!=='result'))process.exitCode=1;
}
