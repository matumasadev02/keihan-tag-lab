import {execFileSync} from 'node:child_process';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {digest} from '../../../engine/phase4-baseline/fixture-run-output.mjs';
import {openMatchCheckpoint} from '../../../engine/phase4-baseline/match-checkpoint.mjs';
import {defaultBoardScenarios,runBoardEntries} from './run-batch.mjs';

// Callers of the API supply the exact version of their input and runner.
export async function resumeBoardBatch({codeVersion,scenarios},{workers=0,...options}){
  if(!/^[a-f0-9]{40}$/.test(codeVersion)||!Array.isArray(scenarios)||scenarios.length<1||scenarios.length>100)
    throw new TypeError('board checkpoint inputs');
  const config={schema:'phase4-board-checkpoint-v1',codeVersion,scenarios:structuredClone(scenarios)};
  const inputHash=digest(config);
  const checkpoint=openMatchCheckpoint({config,inputHash},options,{
    count:config.scenarios.length,
    validate(record,index){
      if(record?.inputHash!==inputHash||record.index!==index||
        typeof record.output!=='string'||record.resultHash!==digest(record.output))return false;
      const {scenario}=JSON.parse(record.output);
      const {teamCount,seed,encounter,readiness=Array(teamCount).fill(true),safetyAt=null}=config.scenarios[index];
      return digest(scenario)===digest({teamCount,seed,encounter,readiness,safetyAt});
    },
    failureDetails:index=>({scenario:config.scenarios[index]})
  });
  if(checkpoint.kind==='hold')return checkpoint;
  const unlock=checkpoint.lock();
  try{
    const entries=checkpoint.indices.map(index=>({index,scenario:config.scenarios[index]}));
    let hold;
    await runBoardEntries(entries,{workers,onChunk(rows){
      for(const row of rows){
        if(hold)return;
        if(row.kind==='result'){
          const output=JSON.stringify(row.match);
          hold=checkpoint.save(row.index,{index:row.index,inputHash,output,resultHash:digest(output)});
        }else{
          hold=checkpoint.recordFailure(row.index,row.kind,row.errorType);
        }
      }
    }});
    if(hold)return hold;
    const {records,...batch}=checkpoint.finish();
    return {...batch,rows:records.map(({index,output})=>({index,kind:'result',match:JSON.parse(output)}))};
  }finally{unlock();}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [directory,workers='0',seedsPerTeam='5',maxNew='100',...extra]=process.argv.slice(2);
  if(!directory||extra.length||!/^[0-8]$/.test(workers)||!/^\d+$/.test(seedsPerTeam)||!/^\d+$/.test(maxNew))
    throw new TypeError('usage: node run-checkpoint.mjs directory [workers] [seeds per team] [max new]');
  const scenarios=defaultBoardScenarios(Number(seedsPerTeam));
  const cwd=fileURLToPath(new URL('../../../',import.meta.url));
  const codeVersion=execFileSync('git',['rev-parse','HEAD'],{cwd,encoding:'utf8'}).trim();
  const batch=await resumeBoardBatch({codeVersion,scenarios},{directory,workers:Number(workers),maxNew:Number(maxNew)});
  console.log(JSON.stringify(batch));
  if(batch.kind==='hold'||batch.failures.length)process.exitCode=1;
}
