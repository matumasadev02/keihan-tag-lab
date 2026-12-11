// Synthetic station-presence templates only: a POI is a labelled station
// surrogate, with zero task time. No real walking/access/evidence/issuance.
import {createBoardActions} from '../../engine/phase4-baseline/board-actions.mjs';
import {enumeratePublicRoots} from './public-history-roots.mjs';
import {commonCommittedVisits} from './committed-visits.mjs';
import {selectPublicVisit} from './m1-selection.mjs';
const text=x=>typeof x==='string'&&x.length>0;
const exact=(x,ks)=>x&&Object.keys(x).length===ks.length&&ks.every(k=>Object.hasOwn(x,k));
export function validateFixtureCatalogue({board,pois,templates,maxStations=4}){
 const stations=board?.input?.stations;
 if(!Array.isArray(stations)||![4,16,32,59].includes(maxStations)||stations.length<4||stations.length>maxStations||new Set(stations).size!==stations.length||!Array.isArray(pois)||!Array.isArray(templates)||
    new Set(pois.map(p=>p?.id)).size!==pois.length||new Set(templates.map(t=>t?.id)).size!==templates.length)
   throw new TypeError('fixture catalogue');
 for(const p of pois)if(!exact(p,['id','stationId','attribute','confirmed'])||!text(p.id)||!stations.includes(p.stationId)||
   !text(p.attribute)||typeof p.confirmed!=='boolean')throw new TypeError('fixture POI');
 for(const t of templates){
   if(!text(t?.id)||!(t.kind==='visit-any'&&exact(t,['id','kind','stationIds'])&&Array.isArray(t.stationIds)&&
      t.stationIds.length&&new Set(t.stationIds).size===t.stationIds.length&&t.stationIds.every(s=>stations.includes(s))||
      t.kind==='attribute'&&exact(t,['id','kind','attribute'])&&text(t.attribute)))throw new TypeError('fixture template');
 }
 return stations;
}
export function generateFixtureMission({board,at,deadline,cap,slot,seed,initialStations,history,pois,templates,waitSeconds=1,maxStates=10000}){
 const stations=validateFixtureCatalogue({board,pois,templates});
 // Validate clock and generation seed even when enumeration cannot complete.
 selectPublicVisit({at,deadline,cap,slot,seed,candidateResult:{kind:'unknown',candidates:[]}});
 const enumeration=enumeratePublicRoots({board,at,cap,initialStations,history,waitSeconds,maxStates});
 let candidateResult=enumeration;
 const feasible=[];
 if(enumeration.kind==='enumerated'){
   const actions=createBoardActions(board);
   // Reachable station sets are computed separately for each possible root.
   // Intersecting all root station sets first would incorrectly reject a
   // template for which different roots can visit different allowed stations.
   const reach=enumeration.roots.map(root=>new Set(commonCommittedVisits({
     at,deadline,cap,stations,roots:[root],targets:stations,actions,waitSeconds
   }).candidates));
   for(const t of templates){
     const targets=t.kind==='visit-any'?t.stationIds:pois.filter(p=>p.confirmed&&p.attribute===t.attribute).map(p=>p.stationId);
     if(reach.length&&targets.length&&reach.every(set=>targets.some(s=>set.has(s))))feasible.push(t.id);
   }
   candidateResult={kind:feasible.length?'candidate-set':'no-common-candidate',candidates:feasible};
 }
 // Reuse the selector as an internal ID draw only; do not publish a
 // template ID masquerading as a station. Never output the selected POI.
 const draw=selectPublicVisit({at,deadline,cap,slot,seed,candidateResult});
 const selected=templates.find(t=>t.id===draw.publicOutput.proposal?.stationId);
 const proposal=selected?{templateId:selected.id,kind:selected.kind,deadline,
   ...(selected.kind==='attribute'?{attribute:selected.attribute}:{stationIds:[...selected.stationIds].sort()})}:null;
 return {nextSeed:draw.nextSeed,internalStatus:draw.internalStatus,publicOutput:{slot,at,proposal}};
}
