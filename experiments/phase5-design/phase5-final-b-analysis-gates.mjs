// Fixed mathematical summaries. Synthetic rehearsal entry points remain fixture-only.
// Reserved metadata is enumerated but never used for engine execution.
import {isDeepStrictEqual} from 'node:util';
import {pathToFileURL} from 'node:url';
import {lockedPlan,fixtureRecord} from './phase5-final-b-preflight.mjs';
const {groups,protocolHash}=lockedPlan();
const specs=[['issued','catalogue'],['achieved','catalogue'],['survival','hunter'],['hunterPoints','hunter']];
const pairs=[[0,2],[1,3],[0,1],[2,3]];
const labels=['fixed-P02','fixed-Belief','expanded-P02','expanded-Belief'];
const mean=xs=>xs.length?xs.reduce((a,b)=>a+b,0)/xs.length:null;
const at95=(n,d)=>20*n>=19*d;
const diff=(m,k,f)=>f==='catalogue'?((m[2][k]-m[0][k])+(m[3][k]-m[1][k]))/2:((m[1][k]-m[0][k])+(m[3][k]-m[2][k]))/2;
const key=g=>[g.profile,g.teamCount,g.controls.phaseOffset,g.controls.rngOrder].join('/');
function describe(rows){
 const received=rows.filter(r=>r.metrics!==null);
 const normal=received.filter(r=>r.metrics.every(m=>m!==null));
 return {expected:rows.length,received:received.length,completeNormal:normal.length,
   normalRate:normal.length/rows.length,
   pairs:pairs.map(([a,b])=>{
     const count=received.filter(r=>r.metrics[a]!==null&&r.metrics[b]!==null).length;
     return {control:labels[a],treatment:labels[b],expected:rows.length,normal:count,rate:count/rows.length};
   }),
   conditions:labels.map((condition,i)=>({condition,normal:received.filter(r=>r.metrics[i]!==null).length,
     abnormal:received.filter(r=>r.metrics[i]===null).length,missing:rows.length-received.length})),
   eligible:at95(normal.length,rows.length)&&pairs.every(([a,b])=>at95(received.filter(r=>r.metrics[a]!==null&&r.metrics[b]!==null).length,rows.length))};
}
function split(rows,f){
 const by=new Map();
 for(const r of rows){const k=f(r.group);if(!by.has(k))by.set(k,[]);by.get(k).push(r);}
 return [...by].map(([key,rows])=>({key,...describe(rows)}));
}
function bootstrap(vectors){
 let rng=80391;const cols=specs.map(()=>[]);
 for(let d=0;d<20000;d++){
   const sums=[0,0,0,0];
   for(let j=0;j<vectors.length;j++){
     rng=(Math.imul(rng,1664525)+1013904223)>>>0;
     const v=vectors[Math.floor(rng/4294967296*vectors.length)];
     v.forEach((x,k)=>sums[k]+=x);
   }
   sums.forEach((s,k)=>cols[k].push(s/vectors.length));
 }
 return cols.map(xs=>{
   xs.sort((a,b)=>a-b);
   const q=p=>{const i=(xs.length-1)*p,j=Math.floor(i);return xs[j]+(xs[Math.min(j+1,xs.length-1)]-xs[j])*(i-j);};
   return {ci95:[q(.025),q(.975)],ci9875:[q(.00625),q(.99375)]};
 });
}
// Public API accepts only a named synthetic scenario, never a user record.
export function rehearse(scenario='all-normal'){
 if(!['all-normal','missing-one','abnormal-two-team','abnormal-three-team','no-captures'].includes(scenario))throw Error('unknown synthetic scenario');
 const target=groups.find(g=>g.profile==='reference'&&g.teamCount===(scenario==='abnormal-three-team'?3:2));
 const rows=groups.map(group=>{
   if(scenario==='missing-one'&&group.id===target.id)return {group,metrics:null};
   const m=fixtureRecord(group).rows.map(r=>({...r.metrics}));
   if(scenario==='no-captures')for(const v of m){v.captures=0;v.survival=1;v.hunterPoints=0;}
   if(scenario.startsWith('abnormal-')&&group.id===target.id)m[0]=null;
   return {group,metrics:m};
 });
 return summarize(rows,scenario);
}

// Optional stored synthetic rows must match every planned group and artificial value.
// Outcomes are manufactured here, independent of any game or reserved seed.
export function rehearseReceipt({missing,abnormal,stored}){
 const known=new Set(groups.map(g=>g.id));
 for(const ids of [missing,abnormal]){
   if(!Array.isArray(ids)||ids.some(id=>!known.delete(id)))throw Error('invalid synthetic receipt');
 }
 const absent=new Set(missing),failed=new Set(abnormal);
 const rows=groups.map((group,index)=>{
   if(absent.has(group.id))return {group,metrics:null};
   const metrics=fixtureRecord(group).rows.map((row,j)=>{
     if(j===0&&failed.has(group.id))return null;
     // Alternate two artificial effects to exercise non-degenerate intervals.
     const v={...row.metrics};
     if(index%2){v.captures=0;v.survival=1;v.hunterPoints=0;}
     return v;
   });
   return {group,metrics};
 });
 if(stored!==undefined&&!isDeepStrictEqual(stored,rows))throw Error('synthetic storage mismatch');
 const checked=stored??rows;
 const out=summarize(checked,'synthetic-storage-pattern');
 return {...out,thresholds:thresholds(out.pooled.map(v=>v.ci9875)),
   byTeam:[2,3].map(n=>{
     const valid=new Set(groups.map(g=>g.seed));
     for(const r of checked)if(!r.metrics?.every(Boolean))valid.delete(r.group.seed);
     const paired=checked.filter(r=>r.group.teamCount===n&&valid.has(r.group.seed));
     const points=mean(paired.map(r=>diff(r.metrics,'hunterPoints','hunter')));
     return {teamCount:n,groups:paired.length,points,perInning:points===null?null:points/n};
   })};
}

// Numerical comparisons only. Never an acceptance decision.
export function thresholds(intervals){
 if(intervals.length!==4)throw Error('interval count');
 if(intervals.some(x=>x===null))return null;
 if(intervals.some(x=>!Array.isArray(x)||x.length!==2||!Number.isFinite(x[0])||
    !Number.isFinite(x[1])||x[0]>x[1]))throw Error('invalid interval');
 const [[issued],[achieved],[,survival],[points]]=intervals;
 return {catalogue:issued>.05&&achieved>=-.05,
   hunter:(survival<-.005||points>.1)&&survival<=.005&&points>=-.1};
}

// Numeric calculation only. Neither verifies evidence nor grants acceptance.
export function pairedStatistics(rows){
 if(rows.length!==groups.length)throw Error('incomplete schedule');
 for(const [i,{group,metrics}] of rows.entries()){
   if(!isDeepStrictEqual(group,groups[i]))throw Error('assignment mismatch');
   if(metrics===null)continue;
   if(!Array.isArray(metrics)||metrics.length!==4)throw Error('condition count');
   for(const m of metrics){
     if(m===null)continue;
     for(const k of ['issued','achieved','captures','survival','hunterPoints']){
       if(!Number.isFinite(m[k])||m[k]<0||m[k]>(k==='hunterPoints'?16*group.teamCount:1))
         throw Error('metric range');
     }
     if(m.achieved>m.issued)throw Error('achievement count');
   }
 }
 const overall=describe(rows),strata=split(rows,g=>g.profile+'/'+g.teamCount),controls=split(rows,key),teams=split(rows,g=>String(g.teamCount));
 const seeds=[...new Set(groups.map(g=>g.seed))];
 const complete=rows.filter(r=>r.metrics?.every(m=>m!==null));
 const blocks=seeds.map(seed=>complete.filter(r=>r.group.seed===seed)).filter(rs=>rs.length===8);
 const vectors=blocks.map(rs=>specs.map(([k,f])=>mean(rs.map(r=>diff(r.metrics,k,f)))));
 const eligible=overall.received===1024&&at95(blocks.length,128)&&strata.every(s=>s.eligible)&&controls.every(s=>s.eligible);
 const ci=eligible?bootstrap(vectors):null;
 // Conservative planned-group partial identification: discard any incomplete
 // four-arm group, give its full contrast the outcome range. Not a CI.
 const sensitivity=specs.map(([metric,factor])=>{
   let lo=0,hi=0;
   for(const r of rows){
     if(r.metrics?.every(m=>m!==null)){const v=diff(r.metrics,metric,factor);lo+=v;hi+=v;}
     else {const b=metric==='hunterPoints'?16*r.group.teamCount:1;lo-=b;hi+=b;}
   }
   return {metric,factor,plannedGroupBounds:[lo/groups.length,hi/groups.length]};
 });
 const captureSeeds=new Set(rows.filter(r=>r.metrics?.some(m=>m&&m.captures>0)).map(r=>r.group.seed)).size;
 return {overall,strata,controls,teams,completeSeedBlocks:blocks.length,expectedSeedBlocks:128,
   eligible,pooled:specs.map(([metric,factor],i)=>({metric,factor,
     mean:mean(vectors.map(v=>v[i])),ci95:ci?.[i].ci95??null,ci9875:ci?.[i].ci9875??null})),
   sensitivity,captureSeeds};
}

function summarize(rows,scenario){
 const {eligible,...stats}=pairedStatistics(rows);
 return {schema:'phase5-b-final-SYNTHETIC-analysis-gates-v1',scenario,protocolHash,synthetic:true,finalLocked:true,authorization:false,
   ...stats,eligibleForSyntheticIntervals:eligible,adoption:'not-authorized-synthetic-only',
   limitations:['synthetic metrics only; no real result ingestion','full planned receipt and 95% gates as proposed in #556',
     'sensitivity bounds are not confidence intervals','zero capture is not proof of equivalence']};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const [scenario,...extra]=process.argv.slice(2);if(extra.length)throw Error('unexpected arguments');
 console.log(JSON.stringify(rehearse(scenario)));
}
