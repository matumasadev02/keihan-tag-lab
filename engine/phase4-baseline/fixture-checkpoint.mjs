import {mkdirSync,realpathSync,readFileSync,writeFileSync,linkSync,unlinkSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {runFixtureIndicesParallel} from './fixture-parallel.mjs';
import {randomUUID} from 'node:crypto';
import {canonicalJSON,digest,prepareFixtureBatch,runFixtureIndex} from './fixture-run-output.mjs';

// Single-process trusted-local checkpoint prototype. A complete record
// becomes visible only after the file has been written. No overwrite;
// interrupted temp files are ignored. Not a power-loss guarantee.
function publish(path,value){
  const temp=path+'.tmp-'+randomUUID();
  try{
    writeFileSync(temp,canonicalJSON(value)+'\n',{flag:'wx',mode:0o600});
    linkSync(temp,path);
  }finally{if(existsSync(temp))unlinkSync(temp);}
}
function read(path){return JSON.parse(readFileSync(path,'utf8'));}
function validate(record,prepared,index){
  const {config,inputHash}=prepared,s=record?.summary;
  return s?.runId===inputHash+':'+index&&s.inputHash===inputHash&&s.seed===config.seeds[index]&&
    digest(s)===record.resultHash&&digest(record.internal)===s.internalHash;
}
const activeCheckpoints=new Set();

function openCheckpoint(input,{directory,maxNew=100}){
  if(typeof directory!=='string'||!directory||!Number.isSafeInteger(maxNew)||maxNew<0||maxNew>100)throw new TypeError('checkpoint options');
  const prepared=prepareFixtureBatch(input),{config,inputHash}=prepared;
  const root=join(directory,inputHash);
  mkdirSync(root,{recursive:true,mode:0o700});
  const key=realpathSync(root);
  const hold=(reason,index=null)=>({kind:'hold',reason,index,inputHash});
  if(activeCheckpoints.has(key))return hold('checkpoint-in-use');
  const manifest=join(root,'config.json');
  try{
    if(!existsSync(manifest))publish(manifest,config);
    if(digest(read(manifest))!==inputHash)return hold('config-conflict');
  }catch{return hold('config-unreadable');}
  const records=[],missing=[];
  // Validate the complete existing prefix/set before running new work.
  for(let i=0;i<config.seeds.length;i++){
    const path=join(root,'run-'+i+'.json');
    if(!existsSync(path)){missing.push(i);continue;}
    try{
      const record=read(path);
      if(!validate(record,prepared,i))return hold('checkpoint-conflict',i);
      records.push({index:i,record});
    }catch{return hold('checkpoint-unreadable',i);}
  }
  let executed=0;
  const reused=records.length,failures=[];
  function recordFailure(index,status,errorType){
    const failure={inputHash,index,seed:config.seeds[index],status,errorType};
    try{publish(join(root,'failure-'+index+'-'+randomUUID()+'.json'),failure);}
    catch{return hold('failure-record-unwritable',index);}
    failures.push(failure);
  }
  function save(index,record){
    try{
      if(!validate(record,prepared,index))return hold('generated-record-conflict',index);
    }catch{return hold('generated-record-conflict',index);}
    try{publish(join(root,'run-'+index+'.json'),record);}
    catch{return hold('checkpoint-unwritable',index);}
    records.push({index,record});executed++;
  }
  function finish(){
    records.sort((a,b)=>a.index-b.index);
    failures.sort((a,b)=>a.index-b.index);
    return {kind:records.length===config.seeds.length?'complete':'partial',config,inputHash,reused,executed,
      failures,records:records.map(x=>x.record)};
  }
  return {key,prepared,indices:missing.slice(0,maxNew),save,recordFailure,finish};
}

export function resumeFixtureBatch(input,options){
  const checkpoint=openCheckpoint(input,options);
  if(checkpoint.kind==='hold')return checkpoint;
  for(const index of checkpoint.indices){
    let hold;
    try{hold=checkpoint.save(index,runFixtureIndex(checkpoint.prepared,index));}
    catch(error){hold=checkpoint.recordFailure(index,'execution-failed',error instanceof Error?error.name:'unknown');}
    if(hold)return hold;
  }
  return checkpoint.finish();
}

// Each completed worker chunk is saved by the parent before the pool finishes.
export async function resumeFixtureBatchParallel(input,{workers=2,...options}){
  const checkpoint=openCheckpoint(input,options);
  if(checkpoint.kind==='hold')return checkpoint;
  activeCheckpoints.add(checkpoint.key);
  try{
    let hold;
    await runFixtureIndicesParallel(checkpoint.prepared,checkpoint.indices,{workers,onChunk(rows){
      for(const row of rows){
        if(hold)return;
        hold=row.kind==='result'?checkpoint.save(row.index,row.record):
          checkpoint.recordFailure(row.index,row.kind==='worker-failure'?'worker-failed':'execution-failed',row.errorType);
      }
    }});
    return hold??checkpoint.finish();
  }finally{activeCheckpoints.delete(checkpoint.key);}
}
