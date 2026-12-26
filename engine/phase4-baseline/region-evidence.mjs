import {isDeepStrictEqual} from 'node:util';

// D024 synthetic regions, not actual geographic boundaries.
// Never return a station, trip, path or hunter location.
const regions={a:'west',b:'west',c:'east',d:'east'};
const tick=x=>Number.isSafeInteger(x)&&x>=0;
export function regionOf(position,regionStations=regions){
  if(regionStations===regions)return ['station','waiting','transfer'].includes(position?.mode)&&Object.hasOwn(regions,position.stationId)?regions[position.stationId]:null;
  const modes=['station','waiting'];
  return modes.includes(position?.mode)?Object.entries(regionStations).find(([,stations])=>stations.includes(position.stationId))?.[0]??null:null;
}
export function regionFrame({runner,inning,slot,samples,maxAge,regionStations=regions}){
  if(!tick(slot)||!tick(maxAge)||!Array.isArray(samples))throw new TypeError('region frame');
  const eligible=samples.filter(s=>s.inning===inning&&s.team===runner&&tick(s.observedAt)&&tick(s.receivedAt)&&
    s.observedAt<=s.receivedAt&&s.receivedAt<=slot).sort((a,b)=>b.observedAt-a.observedAt);
  const latest=eligible[0];
  const unknown={slot,teamId:runner,region:null,observedAt:null};
  if(!latest||slot-latest.observedAt>maxAge||latest.verified!==true||
    !(regionStations===regions?['west','east'].includes(latest.region):Object.hasOwn(regionStations,latest.region)))return unknown;
  if(eligible.filter(s=>s.observedAt===latest.observedAt).some(s=>s.verified!==true||s.region!==latest.region))return unknown;
  return {slot,teamId:runner,region:latest.region,observedAt:latest.observedAt};
}
// Publicly fixed objective. No inferred visit from an itinerary or in-transit destination.
export const missionPlan=()=>[{id:'m1',start:0,deadline:4}];
export function visitEvidence({position,runner,inning,at,verified,sampleAt=2,stationId=null}){
  const present=stationId===null?regionOf(position)==='west':
    ['station','waiting','transfer'].includes(position?.mode)&&position.stationId===stationId;
  if(at!==sampleAt||verified!==true||!present)return null;
  return {gate:true,inning,id:'synthetic-main-visit',seq:1,tick:at,receipt:at,verdict:'verified',
    resolvedAt:at,kind:'main-achieve',target:'m1',actor:runner};
}

// Isolated synthetic clock. Only the issuer sees local reports, including
// those created earlier in this tick but not yet received by settlement.
export function confirmRegionSlot({match,inning,runner,slot},reports){
  if(reports.some(r=>r.occurredAt<=slot))return null;
  return {issuer:'synthetic-clock',match,inning,runner,through:slot,receivedAt:slot,continuing:true};
}

// Exactly one fresh, local confirmation or no disclosure. No catch-up.
export function confirmedFrame({match,inning,runner,slot},frame,proof){
  if(frame.slot!==slot||frame.teamId!==runner)throw new TypeError('region scope');
  // No external verification field or other extensions in the local format.
  const confirmed=isDeepStrictEqual(proof,{issuer:'synthetic-clock',match,inning,runner,
    through:slot,receivedAt:slot,continuing:true});
  return Object.freeze({slot,teamId:runner,region:confirmed?frame.region:null,
    observedAt:confirmed?frame.observedAt:null});
}
