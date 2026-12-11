// Adapter only for already-authorized synthetic regionFrame output.
// Caller must supply actual delivered frames for one known inning.
// Do not turn a private sample or a missing scheduled frame into a disclosure.
const tick=x=>Number.isSafeInteger(x)&&x>=0;
const text=x=>typeof x==='string'&&x.length>0;
const exact=(x,keys)=>x&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
export function convertRegionHistory({inningId,runner,at,start=0,absolute=false,stations,regions,frames,maxStations=4}){
 if(typeof absolute!=='boolean'||!text(inningId)||!text(runner)||![at,start].every(tick)||start>at||
   !Array.isArray(stations)||![4,16,32,59].includes(maxStations)||stations.length<4||stations.length>maxStations||!stations.every(text)||new Set(stations).size!==stations.length||
   !regions||!Array.isArray(frames))throw new TypeError('region fixture');
 const values=Object.values(regions);
 if(!values.length||values.some(v=>!Array.isArray(v)||!v.length||v.some(s=>!stations.includes(s)))||
   new Set(values.flat()).size!==stations.length||values.flat().length!==stations.length)throw new TypeError('region partition');
 const offset=absolute?0:start;
 const seen=new Map();
 for(const item of frames){
   if(!exact(item,['inningId','frame'])||item.inningId!==inningId)throw new TypeError('inning mismatch');
   const f=item.frame;
   if(!exact(f,['slot','teamId','region','observedAt'])||f.teamId!==runner||!tick(f.slot)||f.slot<start||f.slot>at||
     (f.region===null?f.observedAt!==null:(!text(f.region)||!Object.hasOwn(regions,f.region)||!tick(f.observedAt)||f.observedAt<start||f.observedAt>f.slot)))
     throw new TypeError('public region frame');
   const row=f.region===null?{observedAt:f.slot-offset,publishedAt:f.slot-offset,stations:null}:
     {observedAt:f.observedAt-offset,publishedAt:f.slot-offset,stations:[...regions[f.region]].sort()};
   const old=seen.get(f.slot);
   if(old&&JSON.stringify(old)!==JSON.stringify(row))throw new TypeError('conflicting frame');
   seen.set(f.slot,row);
 }
 return [...seen.entries()].sort((a,b)=>a[0]-b[0]).map(x=>x[1]);
}
