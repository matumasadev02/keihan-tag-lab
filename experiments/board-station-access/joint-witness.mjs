// Joint certificate is valid only for full comparisons made by compareAccessBatch,
// using one and the same deterministic baseline route per OD for every candidate.
// A mere zero delay after rerunning a different route is not a certificate.
export function certifyJointWitness(report,stationIds){
 const ids=[...stationIds].sort();
 if(ids.length<2||new Set(ids).size!==ids.length)throw Error("invalid joint candidate set");
 const n=(1+Math.sqrt(1+4*report.full.baselineSearches))/2;
 if(!Number.isSafeInteger(n)||ids.length>=n-1)throw Error("invalid full board");
 const common=(n-1)*(n-2),pairs=(n-ids.length)*(n-ids.length-1);
 for(const id of ids){
  const rows=report.full.results.filter(x=>x.stationId===id);
  if(rows.length!==1)throw Error("candidate missing or duplicated: "+id);
  const row=rows[0];
  if(row.totalCommonPairs!==common||row.comparedPairs!==common||row.witnessUnchanged!==common||row.baselineReachable!==common||row.lockedReachable!==common||row.rerunPairs!==0||row.unreachableByMonotonicity!==0||row.worsened!==0||row.lost!==0)throw Error("not certified: "+id);
 }
 return {name:report.name,stationIds:ids,remainingStations:n-ids.length,commonPairs:pairs,excludedEndpointPairs:n*(n-1)-pairs,unchanged:pairs,additionalSearches:0};
}
