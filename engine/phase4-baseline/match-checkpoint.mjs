import {mkdirSync,realpathSync,readFileSync,writeFileSync,linkSync,unlinkSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {canonicalJSON,digest} from './fixture-run-output.mjs';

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
const activeCheckpoints=new Set();

export function openMatchCheckpoint({config,inputHash},{directory,maxNew=100},{count,validate,failureDetails}){
  if(typeof directory!=='string'||!directory||!Number.isSafeInteger(maxNew)||maxNew<0||maxNew>100)throw new TypeError('checkpoint options');
  const path=join(directory,inputHash);
  mkdirSync(path,{recursive:true,mode:0o700});
  const root=realpathSync(path);
  const hold=(reason,index=null)=>({kind:'hold',reason,index,inputHash});
  if(activeCheckpoints.has(root))return hold('checkpoint-in-use');
  const manifest=join(root,'config.json');
  try{
    if(!existsSync(manifest))publish(manifest,config);
    if(digest(read(manifest))!==inputHash)return hold('config-conflict');
  }catch{return hold('config-unreadable');}
  const records=[],missing=[];
  // Validate the complete existing prefix/set before running new work.
  for(let i=0;i<count;i++){
    const path=join(root,'run-'+i+'.json');
    if(!existsSync(path)){missing.push(i);continue;}
    try{
      const record=read(path);
      if(!validate(record,i))return hold('checkpoint-conflict',i);
      records.push({index:i,record});
    }catch{return hold('checkpoint-unreadable',i);}
  }
  let executed=0;
  const reused=records.length,failures=[];
  function recordFailure(index,status,errorType){
    const failure={inputHash,index,...failureDetails(index),status,errorType};
    try{publish(join(root,'failure-'+index+'-'+randomUUID()+'.json'),failure);}
    catch{return hold('failure-record-unwritable',index);}
    failures.push(failure);
  }
  function save(index,record){
    try{
      if(!validate(record,index))return hold('generated-record-conflict',index);
    }catch{return hold('generated-record-conflict',index);}
    try{publish(join(root,'run-'+index+'.json'),record);}
    catch{return hold('checkpoint-unwritable',index);}
    records.push({index,record});executed++;
  }
  function finish(){
    records.sort((a,b)=>a.index-b.index);
    failures.sort((a,b)=>a.index-b.index);
    return {kind:records.length===count?'complete':'partial',config,inputHash,reused,executed,
      failures,records:records.map(x=>x.record)};
  }
  function lock(){
    activeCheckpoints.add(root);
    return ()=>activeCheckpoints.delete(root);
  }
  return {indices:missing.slice(0,maxNew),save,recordFailure,finish,lock};
}
