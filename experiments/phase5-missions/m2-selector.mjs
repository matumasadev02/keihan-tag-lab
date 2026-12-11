// Selection arithmetic only. Caller supplies synthetic scores, not proof of
// feasibility. All criteria are benefits (higher is better). No live issuance.
const tick=x=>Number.isSafeInteger(x)&&x>=0;
const score=x=>tick(x)&&x<=1000;
const cmp=(a,b)=>a<b?-1:a>b?1:0;
export function selectScoredFixture({candidates,weights,seed,method}){
 if(!['M1','M2a','M2b','M2c'].includes(method)||!tick(seed)||seed>0xffffffff||
   !Array.isArray(weights)||weights.length<1||weights.length>16||!weights.every(score)||
   !Array.isArray(candidates)||candidates.length>1000)throw new TypeError('selection fixture');
 const seen=new Set();
 const rows=candidates.map(c=>{
   if(typeof c?.id!=='string'||!c.id||seen.has(c.id)||!Array.isArray(c.scores)||c.scores.length!==weights.length||!c.scores.every(score))throw new TypeError('candidate score');
   seen.add(c.id);
   return {id:c.id,scores:[...c.scores],total:c.scores.reduce((a,s,i)=>a+BigInt(s)*BigInt(weights[i]),0n)};
 }).sort((a,b)=>cmp(a.id,b.id));
 const nextSeed=(Math.imul(seed,1664525)+1013904223)>>>0;
 if(!rows.length)return {nextSeed,selectedId:null,eligibleIds:[],fallback:null};
 let eligible=rows,fallback=null;
 if(method==='M2a'){
   const best=rows.reduce((a,r)=>r.total>a?r.total:a,0n);
   eligible=rows.filter(r=>r.total===best);
 }
 if(method==='M2b')eligible=rows.filter(r=>!rows.some(q=>q.scores.every((s,i)=>s>=r.scores[i])&&q.scores.some((s,i)=>s>r.scores[i])));
 let chosen;
 if(method==='M2c'){
   const total=eligible.reduce((a,r)=>a+r.total,0n);
   if(total===0n)fallback='uniform-zero-weight';
   else{
     let draw=BigInt(nextSeed)*total/4294967296n;
     for(const r of eligible){if(draw<r.total){chosen=r;break;}draw-=r.total;}
   }
 }
 // Fixed 32-bit draw; finite-grid mapping is not perfectly uniform for
 // arbitrary cardinality. Preserve one draw per slot rather than resampling.
 if(!chosen)chosen=eligible[Number(BigInt(nextSeed)*BigInt(eligible.length)/4294967296n)];
 return {nextSeed,selectedId:chosen.id,eligibleIds:eligible.map(r=>r.id),fallback};
}
