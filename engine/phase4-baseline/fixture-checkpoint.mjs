import {mkdirSync,readFileSync,writeFileSync,linkSync,unlinkSync,existsSync} from 'node:fs';
import {join} from 'node:path';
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
export function resumeFixtureBatch(input,{directory,maxNew=100}){
  if(typeof directory!=='string'||!directory||!Number.isSafeInteger(maxNew)||maxNew<0||maxNew>100)throw new TypeError('checkpoint options');
  const prepared=prepareFixtureBatch(input),{config,inputHash}=prepared;
  const root=join(directory,inputHash);
  mkdirSync(root,{recursive:true,mode:0o700});
  const manifest=join(root,'config.json');
  const hold=(reason,index=null)=>({kind:'hold',reason,index,inputHash});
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
  for(const i of missing.slice(0,maxNew)){
    try{
      const record=runFixtureIndex(prepared,i);
      if(!validate(record,prepared,i))return hold('generated-record-conflict',i);
      publish(join(root,'run-'+i+'.json'),record);
      records.push({index:i,record});executed++;
    }catch(error){
      // A failed attempt is separate from a settled result, and remains
      // retryable. Store type only; raw exception text may expose data.
      const failure={inputHash,index:i,seed:config.seeds[i],status:'execution-failed',errorType:error instanceof Error?error.name:'unknown'};
      try{publish(join(root,'failure-'+i+'-'+randomUUID()+'.json'),failure);}catch{return hold('failure-record-unwritable',i);}
      failures.push(failure);
    }
  }
  records.sort((a,b)=>a.index-b.index);
  return {kind:records.length===config.seeds.length?'complete':'partial',config,inputHash,reused,executed,
    failures,records:records.map(x=>x.record)};
}
