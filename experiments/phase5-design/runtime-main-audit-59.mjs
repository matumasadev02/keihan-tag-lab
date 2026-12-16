// Development-only audit run on the existing fixed board.
import {pathToFileURL} from 'node:url';
import {createBoardMatch} from '../../engine/phase4-baseline/board-match.mjs';
import {linked59Settings,protocol as linkedProtocol} from './linked-sub-59.mjs';
export function runRuntimeAudit59(){
 const records=[];
 for(const teamCount of [2,3])for(const encounter of ['denied','verified']){
   const settings=linked59Settings(teamCount,true);
   settings.researchLoop.mainEvidenceAuditMode=true;
   const m=createBoardMatch(settings)({teamCount,seed:linkedProtocol.seed,encounter});
   const r=m.result;
   records.push({teamCount,encounter,kind:r.kind,reason:r.reason,sourceHashes:m.manifest.sourceHashes,
     innings:Array.from({length:teamCount},(_,j)=>{
       const i=r.boardInnings[j],settled=i?r.innings.find(x=>x.inning===i.inning):null;
       return i?{index:j+1,status:settled?'settled':'not-settled',audit:i.mainEvidenceAudit,
         L:settled?.L??null,main: settled?.main.map(x=>x.result?.status??null)??null,
         sub:settled?.sub.map(x=>x.result?.status??null)??null}:{index:j+1,status:'not-reached'};
     })});
 }
 return {schema:'phase5-runtime-audit-59-v1',seed:linkedProtocol.seed,finalLocked:true,adoption:'development-only',records};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)console.log(JSON.stringify(runRuntimeAudit59()));
