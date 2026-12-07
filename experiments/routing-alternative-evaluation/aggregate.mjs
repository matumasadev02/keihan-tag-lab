// Aggregate CLI slices by exact ordered pair index; never average slice quantiles.
const req=(ok,message)=>{if(!ok)throw new Error(message)};
const nat=x=>Number.isSafeInteger(x)&&x>=0;
const canon=x=>x===null||typeof x!=="object"?JSON.stringify(x):Array.isArray(x)?"["+x.map(canon).join(",")+"]":"{"+Object.keys(x).sort().map(k=>JSON.stringify(k)+":"+canon(x[k])).join(",")+"}";
export function summarizeRows(rows){
 const delays=rows.map(r=>r.bestDelaySeconds).filter(x=>x!==null).sort((a,b)=>a-b);
 const q=p=>delays[Math.ceil(delays.length*p)-1]??null;
 return {pairs:rows.length,baselineReachable:rows.filter(r=>r.baselineSeconds!==null).length,
 alternativeReachable:delays.length,zeroDelay:delays.filter(x=>x===0).length,
 distinctAlternatives:rows.reduce((n,r)=>n+r.alternatives,0),
 attempted:rows.reduce((n,r)=>n+r.attempted,0),omitted:rows.reduce((n,r)=>n+r.omitted,0),
 unreachableExclusions:rows.reduce((n,r)=>n+r.unreachableExclusions,0),
 bestDelaySeconds:{p50:q(.5),p90:q(.9),max:delays.at(-1)??null}};
}
export function aggregateSlices(stations,slices,{requireComplete=false}={}){
 req(Array.isArray(stations)&&stations.length>=2&&stations.every(x=>typeof x==="string"&&x.length)&&new Set(stations).size===stations.length,"invalid stations");
 req(Array.isArray(slices)&&slices.length>0,"no slices");
 const ids=[...stations].sort(),pairs=ids.flatMap(origin=>ids.filter(destination=>destination!==origin).map(destination=>({origin,destination})));
 const settings=s=>({name:s.name,options:s.options,startTime:s.startTime,maxExclusions:s.maxExclusions});
 const expected=settings(slices[0]);
 req(typeof expected.name==="string"&&expected.options&&nat(expected.options.horizon)&&nat(expected.startTime)&&expected.startTime<=expected.options.horizon&&nat(expected.maxExclusions)&&expected.maxExclusions<=64,"invalid settings");
 const byIndex=new Map();
 for(const s of slices){
  req(s.status==="unadopted experimental comparison","unexpected report schema");
  req(canon(settings(s))===canon(expected),"mixed scenario settings");
  req(s.totalPairs===pairs.length&&nat(s.offset)&&nat(s.count)&&s.count>0&&s.count<=pairs.length-s.offset&&Array.isArray(s.rows)&&s.rows.length===s.count,"invalid slice range");
  for(const [i,row] of s.rows.entries()){
   const index=s.offset+i,pair=pairs[index];
   req(row.origin===pair.origin&&row.destination===pair.destination,"pair order mismatch");
   req(!byIndex.has(index),"duplicate pair index");
   req(["alternatives","attempted","omitted","unreachableExclusions"].every(k=>nat(row[k])),"invalid counts");
   req((row.baselineSeconds===null||nat(row.baselineSeconds))&&(row.bestDelaySeconds===null||nat(row.bestDelaySeconds)),"invalid time");
   req(row.attempted<=expected.maxExclusions&&row.alternatives+row.unreachableExclusions<=row.attempted,"inconsistent exclusions");
   req((row.alternatives===0)===(row.bestDelaySeconds===null),"inconsistent alternative delay");
   req(row.baselineSeconds!==null||[row.alternatives,row.attempted,row.omitted,row.unreachableExclusions].every(x=>x===0),"unreachable baseline has exclusions");
   if(row.baselineSeconds!==null)req(row.baselineSeconds+(row.bestDelaySeconds??0)<=expected.options.horizon-expected.startTime,"time beyond horizon");
   byIndex.set(index,row);
  }
  req(canon(s.metrics)===canon(summarizeRows(s.rows)),"slice metrics mismatch");
 }
 const missingOffsets=[];for(let i=0;i<pairs.length;i++)if(!byIndex.has(i))missingOffsets.push(i);
 if(requireComplete)req(!missingOffsets.length,"incomplete coverage");
 const rows=[...byIndex].sort(([a],[b])=>a-b).map(([,r])=>r);
 return {...expected,complete:!missingOffsets.length,totalPairs:pairs.length,coveredPairs:rows.length,missingOffsets,metrics:summarizeRows(rows),byOrigin:ids.map(origin=>({origin,metrics:summarizeRows(rows.filter(r=>r.origin===origin))})),rows};
}
