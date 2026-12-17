// Development-only runtime diagnostic trial. No reserved seed.
import {pathToFileURL} from 'node:url';
import {isDeepStrictEqual} from 'node:util';
import {createBoardMatch} from '../../engine/phase4-baseline/board-match.mjs';
import {planGroups,settingsForCondition,protocolHash} from './phase5-b-pilot.mjs';

export function countPredictionAudit(result){
 let decisions=0,required=0,budgetExhausted=0;
 const reasons={};
 for(const i of result.boardInnings)for(const action of i.researchActions){
   const a=action.predictionAudit;
   if(!a||typeof a.required!=='boolean'||typeof a.budgetExhausted!=='boolean'||
      a.reason!==action.reason||a.budgetExhausted!==(a.required&&a.reason==='budget-exhausted')||
      a.required!==(a.reason!=='no-forecast'))throw Error('prediction audit mismatch');
   decisions++;required+=+a.required;budgetExhausted+=+a.budgetExhausted;
   reasons[a.reason]=(reasons[a.reason]??0)+1;
 }
 return {decisions,required,budgetExhausted,rate:required?budgetExhausted/required:null,reasons};
}
export function run(){
 const records=[];
 for(const teamCount of [2,3]){
   const g=planGroups().find(g=>g.profile==='reference'&&g.teamCount===teamCount&&g.seed===100054);
   for(const condition of g.conditions.filter(c=>c.hunterMode==='belief')){
     const settings=settingsForCondition(g,condition);
     const scenario={teamCount,seed:g.seed,encounter:'verified',researchControls:g.controls};
     const control=createBoardMatch(settings)(scenario);
     const treated=createBoardMatch({...settings,researchLoop:{...settings.researchLoop,predictionAuditMode:true}})(scenario);
     const counts=countPredictionAudit(treated.result);
     const clean=structuredClone(treated);
     delete clean.manifest.researchLoop.predictionAuditMode;
     for(const i of clean.result.boardInnings)for(const a of i.researchActions)delete a.predictionAudit;
     if(!isDeepStrictEqual(clean,control))throw Error('prediction audit changed match');
     records.push({group:g.id,condition,kind:treated.result.kind,sourceHashes:treated.manifest.sourceHashes,counts});
   }
 }
 return {schema:'phase5-belief-prediction-audit-v1',protocolHash,finalLocked:true,records,
   limitations:['forecast invocation counts, not wall-clock costs or independent legality proof','single development seed'],
   adoption:'development-only'};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)console.log(JSON.stringify(run()));
