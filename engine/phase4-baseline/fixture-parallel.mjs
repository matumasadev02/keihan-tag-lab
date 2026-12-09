import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
import {digest,prepareFixtureBatch,runFixtureIndex} from './fixture-run-output.mjs';

function runIndices(prepared,indices){
  return indices.map(index=>{
    try{return {index,kind:'result',record:runFixtureIndex(prepared,index)};}
    catch(error){return {index,kind:'failure',errorType:error instanceof Error?error.name:'unknown'};}
  });
}
// This file is also the worker entrypoint. Workers never write a checkpoint.
if(!isMainThread){
  parentPort.postMessage(runIndices(workerData.prepared,workerData.indices));
}
function validateRows(prepared,indices,rows){
  if(!Array.isArray(rows)||rows.length!==indices.length)throw Error('worker output count');
  const expected=new Set(indices);
  for(const row of rows){
    if(!expected.delete(row?.index))throw Error('worker index conflict');
    if(row.kind==='failure'){
      if(typeof row.errorType!=='string'||!row.errorType)throw Error('worker failure type');
      continue;
    }
    const r=row.record,s=r?.summary,i=row.index;
    if(row.kind!=='result'||s?.runId!==prepared.inputHash+':'+i||s.inputHash!==prepared.inputHash||
      s.seed!==prepared.config.seeds[i]||digest(s)!==r.resultHash||digest(r.internal)!==s.internalHash)
      throw Error('worker result conflict');
  }
}
// Bounded worker pool for the existing 4-station adapter. A single
// parent validates identities and restores index order. No wall-clock
// values are included in the result or its hashes.
export async function runFixtureIndicesParallel(prepared,indices,{workers=2}={}){
  if(!Number.isInteger(workers)||workers<1||workers>8||!Array.isArray(indices)||
    !Array.from(indices).every(i=>Number.isInteger(i)&&i>=0&&i<prepared.config.seeds.length)||
    new Set(indices).size!==indices.length||digest(prepared.config)!==prepared.inputHash)throw TypeError('parallel fixture inputs');
  if(!indices.length)return [];
  const chunks=Array.from({length:Math.min(workers,indices.length)},()=>[]);
  indices.forEach((i,j)=>chunks[j%chunks.length].push(i));
  const active=[];
  try{
    const promises=chunks.map(chunk=>{
      const worker=new Worker(new URL(import.meta.url),{workerData:{prepared,indices:chunk}});
      active.push(worker);
      return new Promise((resolve,reject)=>{
        let rows=null;
        worker.once('message',value=>{rows=value;});
        worker.once('error',reject);
        worker.once('exit',code=>{
          if(code!==0||rows===null){reject(Error('worker did not complete'));return;}
          try{validateRows(prepared,chunk,rows);resolve(rows);}catch(error){reject(error);}
        });
      });
    });
    return (await Promise.all(promises)).flat().sort((a,b)=>a.index-b.index);
  }finally{await Promise.allSettled(active.map(w=>w.terminate()));}
}
export async function runFixtureParallel(input,options){
  const prepared=prepareFixtureBatch(input);
  const rows=await runFixtureIndicesParallel(prepared,prepared.config.seeds.map((_,i)=>i),options);
  return {...prepared,records:rows.filter(r=>r.kind==='result').map(r=>r.record),
    failures:rows.filter(r=>r.kind==='failure').map(r=>({inputHash:prepared.inputHash,index:r.index,seed:prepared.config.seeds[r.index],status:'execution-failed',errorType:r.errorType}))};
}
