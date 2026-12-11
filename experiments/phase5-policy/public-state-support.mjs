// Four-station public support only. Distinct root descriptions are not
// equally probable; no probability or actual hidden position is inferred.
import {enumeratePublicRoots} from '../phase5-missions/public-history-roots.mjs';
export function estimatePublicSupport({board,at,cap,initialStations,history,waitSeconds=1,maxStates=10000}){
 const r=enumeratePublicRoots({board,at,cap,initialStations,history,waitSeconds,maxStates});
 if(r.kind!=='enumerated')return {kind:r.kind,stationIds:[],commitments:[],rootCount:null};
 const stationary=new Set(),moving=new Map();
 for(const root of r.roots){
   if(['station','waiting','transfer'].includes(root.mode))stationary.add(root.stationId);
   else if(['walking','on-train'].includes(root.mode)){
     const c={mode:root.mode,fromStationId:root.fromStationId,toStationId:root.toStationId,arrivalAt:root.arrivalAt,
       ...(root.mode==='on-train'?{platformId:root.platformId}:{})};
     moving.set(JSON.stringify(c),c);
   }else throw new TypeError('unknown root mode');
 }
 return {kind:'estimated-support',stationIds:[...stationary].sort(),commitments:[...moving.keys()].sort().map(k=>moving.get(k)),rootCount:r.roots.length};
}
