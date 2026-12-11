// One record per match and prevalidated shared-condition key.
// No missing or non-final outcome is converted to a zero.
const states=['normal','pending','exception','failed'];
function index(rows){
 if(!Array.isArray(rows))throw new TypeError('rows');
 const map=new Map();
 for(const r of rows){
  if(!r||typeof r.key!=='string'||!r.key||!states.includes(r.state)||
     (r.state==='normal'?!Number.isFinite(r.value):r.value!==null)||map.has(r.key))throw new TypeError('match record');
  map.set(r.key,r);
 }
 return map;
}
export function pairedSummary(control,treatment){
 const a=index(control),b=index(treatment);
 const keys=[...new Set([...a.keys(),...b.keys()])].sort();
 const counts={},differences=[];
 for(const key of keys){
   const x=a.get(key),y=b.get(key);
   const pair=(x?.state??'missing')+'/'+(y?.state??'missing');
   counts[pair]=(counts[pair]??0)+1;
   if(pair==='normal/normal'){
     const delta=y.value-x.value;
     if(!Number.isFinite(delta))throw new RangeError('difference overflow');
     differences.push({key,delta});
   }
 }
 const n=differences.length;
 const mean=n?differences.reduce((s,r)=>s+r.delta/n,0):null;
 if(n&&!Number.isFinite(mean))throw new RangeError('mean overflow');
 return {pairs:keys.length,completePairs:n,statusCounts:counts,differences,meanDifference:mean};
}
