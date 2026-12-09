import {runFixtureIndicesParallel} from './fixture-parallel.mjs';
import {digest,prepareFixtureBatch,runFixtureIndex} from './fixture-run-output.mjs';
import {openMatchCheckpoint} from './match-checkpoint.mjs';

function validate(record,prepared,index){
  const {config,inputHash}=prepared,s=record?.summary;
  return s?.runId===inputHash+':'+index&&s.inputHash===inputHash&&s.seed===config.seeds[index]&&
    digest(s)===record.resultHash&&digest(record.internal)===s.internalHash;
}
function openCheckpoint(prepared,options){
  const {seeds}=prepared.config;
  return openMatchCheckpoint(prepared,options,{
    count:seeds.length,
    validate:(record,index)=>validate(record,prepared,index),
    failureDetails:index=>({seed:seeds[index]})
  });
}

export function resumeFixtureBatch(input,options){
  const prepared=prepareFixtureBatch(input);
  const checkpoint=openCheckpoint(prepared,options);
  if(checkpoint.kind==='hold')return checkpoint;
  for(const index of checkpoint.indices){
    let hold;
    try{hold=checkpoint.save(index,runFixtureIndex(prepared,index));}
    catch(error){hold=checkpoint.recordFailure(index,'execution-failed',error instanceof Error?error.name:'unknown');}
    if(hold)return hold;
  }
  return checkpoint.finish();
}

// Each completed worker chunk is saved by the parent before the pool finishes.
export async function resumeFixtureBatchParallel(input,{workers=2,...options}){
  const prepared=prepareFixtureBatch(input);
  const checkpoint=openCheckpoint(prepared,options);
  if(checkpoint.kind==='hold')return checkpoint;
  const unlock=checkpoint.lock();
  try{
    let hold;
    await runFixtureIndicesParallel(prepared,checkpoint.indices,{workers,onChunk(rows){
      for(const row of rows){
        if(hold)return;
        hold=row.kind==='result'?checkpoint.save(row.index,row.record):
          checkpoint.recordFailure(row.index,row.kind==='worker-failure'?'worker-failed':'execution-failed',row.errorType);
      }
    }});
    return hold??checkpoint.finish();
  }finally{unlock();}
}
