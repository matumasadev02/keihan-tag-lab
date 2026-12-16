// Opt-in closed-loop development run. No changes to the existing B plan.
import {pathToFileURL} from 'node:url';
import {createBoardMatch} from '../../engine/phase4-baseline/board-match.mjs';
import {profiles,settingsFor} from './long-balance.mjs';
export function runMultiSlotClosedLoop(){
 const records=[];
 for(const teamCount of [2,3]){
   const settings=settingsFor(profiles[0],'lookahead',teamCount);
   settings.regionConfig.publicationOffsets=[1,300,601,900,1200,1500];
   Object.assign(settings.researchLoop,{missionMode:'M2a',hunterMode:'baseline',multiSlotOffsets:[1,601]});
   const match=createBoardMatch(settings)({teamCount,seed:100054,encounter:'denied'});
   const r=match.result;
   const normal=r.kind==='normal'&&!r.timeline.some(e=>e.kind==='settlement'&&e.status==='exception');
   records.push({teamCount,normal,kind:r.kind,reason:r.reason,sourceHashes:match.manifest.sourceHashes,
     innings:Array.from({length:teamCount},(_,j)=>{
       const i=r.boardInnings[j],settled=i?r.innings.find(x=>x.inning===i.inning):null;
       if(!i||!normal||!settled)return {index:j+1,status:'not-compared'};
       return {index:j+1,inning:i.inning,status:'compared',terminal:settled.terminal,
         slots:[0,1].map(slot=>{
           const t=i.researchProposalTraces.find(x=>x.slot===slot);
           const m=settled.main.find(x=>x.id==='m'+(slot+1));
           return {slot,generation:t?.internalStatus??'not-reached',proposal:t?.proposal??null,result:m?.result??null};
         }),notices:i.mainNotices};
     })});
 }
 return {schema:'phase5-closed-loop-multiple-main-v1',seed:100054,finalLocked:true,records,adoption:'development-only'};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)console.log(JSON.stringify(runMultiSlotClosedLoop()));
