import {convertRegionHistory} from '../phase5-missions/public-region-history.mjs';
const exact=(x,ks)=>x&&Object.keys(x).length===ks.length&&ks.every(k=>Object.hasOwn(x,k));
const text=x=>typeof x==='string'&&x.length>0;
// Synthetic opt-in contract. The policy sees only recipient-scoped delivered
// region frames, not the private samples or actual initial hunter stations.
export function hunterPublicHistory({inning,runner,hunterIds,at,start,absolute,stations,regions,notices,maxStations=4}){
 if(!text(inning)||!text(runner)||!Array.isArray(hunterIds)||!hunterIds.length||hunterIds.length>2||
   new Set(hunterIds).size!==hunterIds.length||hunterIds.some(x=>!text(x)||x===runner)||!Array.isArray(notices))throw new TypeError('hunter publication scope');
 for(const n of notices)if(!exact(n,['inningId','recipientTeamId','frame'])||n.inningId!==inning||n.recipientTeamId!==runner||
   !hunterIds.includes(n.frame?.teamId))throw new TypeError('hunter publication recipient or source');
 return hunterIds.map(id=>({id,initialStations:[...stations].sort(),history:convertRegionHistory({inningId:inning,runner:id,at,start,absolute,stations,regions,maxStations,
   frames:notices.filter(n=>n.frame.teamId===id).map(n=>({inningId:inning,frame:n.frame}))})}));
}
