// F8 internal catalogue only. Never convert a POI into a confirmed station visit.
const SHA=/^[0-9a-f]{64}$/;
const TYPES=new Set(['node','way','relation']);
const ROUTES=new Set(['unknown-connection','reached-research-only','not-reached','bound-exceeded','restriction-unsupported']);
function fail(message){throw new TypeError(message);}
const sortText=(a,b)=>a<b?-1:a>b?1:0;
export function collectGeodataCandidates({report,stationIds,expectedSnapshotId,expectedInputSha256}){
 if(!Array.isArray(stationIds)||stationIds.length!==59||stationIds.some(s=>typeof s!=='string'||!s)||new Set(stationIds).size!==59)fail('fixed station board required');
 if(!SHA.test(expectedSnapshotId)||report?.schema!=='phase5-integrated-route-query-v1'||report.status!=='research-only'||report.missionEligible!==false||report.snapshotId!==expectedSnapshotId||!Array.isArray(report.groups))fail('research snapshot required');
 if(!expectedInputSha256||!Object.keys(expectedInputSha256).length||
    JSON.stringify(Object.entries(report.inputSha256??{}).sort())!==JSON.stringify(Object.entries(expectedInputSha256).sort())||
    Object.values(expectedInputSha256).some(v=>typeof v!=='string'||!SHA.test(v)))fail('fixed input hashes required');
 const board=new Set(stationIds),groups=new Set(),all=new Map();
 let truncated=false,untestedMatches=0;
 for(const g of report.groups){
   if(!board.has(g.stationId)||groups.has(g.stationId)||g.missionEligible!==false||!Array.isArray(g.results)||
      !Number.isSafeInteger(g.untestedMatches)||g.untestedMatches<0||typeof g.resultTruncated!=='boolean')fail('invalid station result');
   groups.add(g.stationId);
   truncated||=g.resultTruncated||g.untestedMatches>0;
   untestedMatches+=g.untestedMatches;
   const seen=new Set();
   for(const row of g.results){
     if(!TYPES.has(row.osmType)||!Number.isSafeInteger(row.osmId)||row.osmId<=0||row.missionEligible!==false||
        row.attributeStatus!=='matched-hint'||!ROUTES.has(row.routeStatus)||row.stationConnectionStatus!=='unknown')fail('invalid research candidate');
     const key=row.osmType+':'+row.osmId;
     if(seen.has(key))fail('duplicate typed identity within station');
     seen.add(key);
     const reached=row.routeStatus==='reached-research-only';
     if(reached){
       if(row.osmType!=='node'||!Number.isFinite(row.distanceM)||row.distanceM<0||
          !Number.isFinite(row.assumedWalkSeconds)||row.assumedWalkSeconds<0||
          row.startHint?.stationOwnership!=='unknown'||typeof row.researchAssumption!=='string')fail('invalid route assumption');
     }else if(row.distanceM!==null||row.assumedWalkSeconds!==null)fail('unknown distance must remain null');
     if(!all.has(key))all.set(key,{candidateId:key,osmType:row.osmType,osmId:row.osmId,
       snapshotId:report.snapshotId,attributeStatus:row.attributeStatus,stationAssociations:[],
       missionEligible:false,confirmed:false});
     all.get(key).stationAssociations.push({stationId:g.stationId,connectionStatus:'unknown',routeStatus:row.routeStatus,
        distanceM:row.distanceM,assumedWalkSeconds:row.assumedWalkSeconds,
        researchAssumption:reached?row.researchAssumption:null,missionEligible:false});
   }
 }
 const candidates=[...all.values()].sort((a,b)=>sortText(a.candidateId,b.candidateId));
 for(const c of candidates)c.stationAssociations.sort((a,b)=>sortText(a.stationId,b.stationId));
 return {schema:'phase5-geodata-internal-catalogue-v1',snapshotId:expectedSnapshotId,
   status:truncated?'incomplete-research-catalogue':'research-catalogue',
   candidates,untestedMatches,missionEligible:false,publicProposal:null,
   limitations:['No station ownership or access verified','No conversion to confirmed fixture POI or public proposal',
   'Station visit verification does not prove POI visit or return within deadline']};
}
