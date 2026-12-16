// Opt-in 59-station stationary linked-sub development trial.
// Same fixed synthetic board, clock and development seed as #591.
// Report internal aggregate outcomes, not a public notification payload.
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {createBoardMatch} from '../../engine/phase4-baseline/board-match.mjs';
import {profiles,settingsFor} from './long-balance.mjs';

const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
export const protocol={schema:'phase5-linked-sub-59-v1',finalLocked:true,seed:100054,
 teams:[2,3],profile:'reference',encounter:'denied',slots:[1,601],waitSeconds:60,
 candidate:'stationary-first-interior-attempt'};
export function linked59Settings(teamCount,enabled){
 if(!protocol.teams.includes(teamCount)||typeof enabled!=='boolean')throw new TypeError('trial scope');
 const settings=settingsFor(profiles.find(p=>p.id===protocol.profile),'lookahead',teamCount);
 settings.regionConfig.publicationOffsets=[1,300,601,900,1200,1500];
 Object.assign(settings.researchLoop,{missionMode:'M2a',hunterMode:'baseline',multiSlotOffsets:[...protocol.slots],
   ...(enabled?{linkedSubMode:true,linkedSub59Mode:true}:{})});
 return settings;
}
function collect(match,teamCount,enabled){
 const r=match.result,normal=r.kind==='normal'&&!r.timeline.some(e=>e.kind==='settlement'&&e.status==='exception');
 return {enabled,kind:r.kind,reason:r.reason,normal,innings:Array.from({length:teamCount},(_,j)=>{
   const i=r.boardInnings[j],settled=i?r.innings.find(x=>x.inning===i.inning):null;
   if(!normal||!i||!settled)return {index:j+1,status:'not-compared'};
   const privateOffers=i.linkedSubPrivateOffers??[];
   const main=settled.main,sub=settled.sub;
   if(!enabled&&(sub.length||privateOffers.length))throw Error('control sub activity');
   for(const s of sub){
     if(!main.some(m=>m.id===s.parent)||s.id!=='linked-'+s.parent)throw Error('unbound sub');
     if(s.result){
       const effect=JSON.stringify(['board-p04',i.inning,'sub',s.id,'end']);
       if(r.ledger.appliedEffects.filter(x=>x===effect).length!==1)throw Error('sub effect count');
     }
     if(s.result?.status==='achieved'&&!privateOffers.some(o=>o.generation===s.id&&o.parent===s.parent))
       throw Error('achievement without internal offer');
   }
   if(i.mainNotices.some(n=>n.attributes.length||n.main.id.startsWith('linked-')))throw Error('unexpected public notice');
   return {index:j+1,status:'compared',inning:i.inning,runner:i.runner,L:settled.L,
     main:main.map(m=>({id:m.id,status:m.result?.status??null})),
     sub:sub.map(s=>({id:s.id,parent:s.parent,status:s.result?.status??null,cause:s.result?.cause??null})),
     offered:privateOffers.length};
 })};
}
export function runLinked59(){
 const records=[];
 for(const teamCount of protocol.teams){
   const scenario={teamCount,seed:protocol.seed,encounter:protocol.encounter};
   const control=createBoardMatch(linked59Settings(teamCount,false))(scenario);
   const linked=createBoardMatch(linked59Settings(teamCount,true))(scenario);
   if(hash(control.manifest.sourceHashes)!==hash(linked.manifest.sourceHashes))throw Error('board mismatch');
   records.push({teamCount,sourceHashes:control.manifest.sourceHashes,control:collect(control,teamCount,false),
     linked:collect(linked,teamCount,true)});
 }
 return {schema:protocol.schema,protocol,protocolHash:hash(protocol),
   environment:{node:process.version,platform:process.platform,arch:process.arch},records,adoption:'development-only'};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)console.log(JSON.stringify(runLinked59()));
