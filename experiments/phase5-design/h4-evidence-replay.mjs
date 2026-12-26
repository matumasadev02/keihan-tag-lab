// Recreate private decision traces only for saved development matches.
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {isDeepStrictEqual as same} from 'node:util';
import {createBoardMatch} from '../../engine/phase4-baseline/board-match.mjs';
import {planGroups,settingsForCondition} from './phase5-b-pilot.mjs';
import {validateRecord} from './phase5-b-evidence-dev.mjs';
import {checkBoundaries} from './h4-boundaries.mjs';
import {origin} from './phase5-b-batch.mjs';

export function auditSource(){
  const root=execFileSync('git',['rev-parse','--show-toplevel'],{encoding:'utf8'}).trimEnd();
  if(join(root,'experiments/phase5-design/h4-evidence-replay.mjs')!==fileURLToPath(import.meta.url))
    throw Error('wrong audit worktree');
  return origin();
}

export function replayEvidence(directory,id,commit,digest){
  const group=planGroups().find(g=>g.id===id);
  if(!group||!/^[a-f0-9]{40}$/.test(commit))throw Error('development group and source required');
  const raw=readFileSync(join(directory,id+'.json'));
  if(createHash('sha256').update(raw).digest('hex')!==digest)throw Error('receipt mismatch');
  const auditOrigin=auditSource();
  const source={...auditOrigin,commit};
  const record=validateRecord(JSON.parse(raw),id,source);
  const cases=record.cases.map(({condition,match})=>{
    const settings=settingsForCondition(group,condition);
    settings.researchLoop.predictionAuditMode=true;
    const traced=createBoardMatch(settings)({teamCount:group.teamCount,seed:group.seed,
      researchControls:group.controls,encounter:'verified',h4Trace:true});
    const {h4Trace,...plain}=traced;
    if(!h4Trace||!same(JSON.parse(JSON.stringify(plain)),match))throw Error('reproduction mismatch');
    return checkBoundaries(id,condition,traced);
  });
  return {id,source,auditOrigin,digest,cases,decision:'hold',authorization:false,finalLocked:true};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{
    if(process.argv.length!==6)throw Error('arguments');
    console.log(JSON.stringify(replayEvidence(...process.argv.slice(2))));
  }catch{
    console.error('Development replay failed. Check group, receipt and source.');
    process.exitCode=1;
  }
}
