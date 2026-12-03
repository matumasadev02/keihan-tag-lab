import assert from "node:assert/strict";
import {pairedScore} from "../scoring-interaction-confirmation/solve.mjs";
export const budgets=[18,21,22,24,26],betas=[0,5,10,15,20,25,30,50,100];
export function* logs(B,log=[],R=B-2){
 if(R<12){yield log;return;}
 for(let a=1;a<=5;a++)for(let b=1;b<=5;b++)yield* logs(B,[...log,a,b],R-a-b-2);
}
export function stats(log){
 let d=0,e=0,c=0;
 for(let i=0;i<log.length;i++){const L=log[i],s=i%2?-1:1;d+=s*L;if(L<5){e+=s*L;c+=s;}}
 assert.equal(e,d+5*c);return {d,e,c};
}
export function numerator({d,e},b,family){
 return 200*d-(family==="S4_H3"?2:1)*b*e;
}
// Independent per-inning integer scoring, in K/(100*T) units.
export function direct(log,b,family){
 let diff=0;
 for(let i=0;i<log.length;i++){
  const L=log[i],c=L<5?1:0,q=family==="S4_H3"?b:0;
  const S=(100-q)*L+q*5*(1-c),H=c*(500-(100-b)*L);
  diff+=(i%2?-1:1)*(S-H);
 }
 return diff;
}
function gcd(a,b){while(b){[a,b]=[b,a%b];}return a;}
function threshold(d,e,family){
 if(!d||!e||Math.sign(d)!==Math.sign(e))return null;
 const a=Math.abs(2*d),b=Math.abs((family==="S4_H3"?2:1)*e),g=gcd(a,b);
 return {n:a/g,d:b/g};
}
export function run(){
 const rows=[],witnesses=[],thresholds=[];
 for(const B of budgets){
  const list=[...logs(B)].map(log=>({log,...stats(log)}));
  for(const family of ["S4_H3","S1_H3"]){
   const histogram={};
   for(const l of list){const t=threshold(l.d,l.e,family);if(t&&t.n<=t.d){const k=t.n+"/"+t.d;histogram[k]=(histogram[k]??0)+1;}}
   thresholds.push({B,family,thresholds:Object.entries(histogram).sort(([a],[b])=>{const [an,ad]=a.split("/").map(Number),[bn,bd]=b.split("/").map(Number);return an/ad-bn/bd;}).map(([fraction,count])=>({fraction,count}))});
   for(const b of betas){
    const row={B,family,b,n:list.length,changes:0,reversals:0,oldTieNewWin:0,oldWinNewTie:0,ties:0,example:null};
    for(const l of list){
     const old=Math.sign(l.d),v=numerator(l,b,family),now=Math.sign(v);
     assert.equal(v,direct(l.log,b,family));
     assert.equal(numerator(stats(l.log.map((x,i,a)=>a[i^1])),b,family)||0,-v||0);
     if([0,10,20,30].includes(b)){
      const id=b===0?"S1_H2":family+"_"+b/10;
      assert.equal(v,10*pairedScore(l.log,id).units);
     }
     if(now===0)row.ties++;
     if(old!==now){row.changes++;if(!old)row.oldTieNewWin++;else if(!now)row.oldWinNewTie++;else{row.reversals++;if(!row.example)row.example={...l,baselineMargin:40*l.d/l.log.length,margin:0.2*v/l.log.length};if(B<=21&&[10,20,30].includes(b))witnesses.push({B,family,b,...l,v});}}
    }
    rows.push(row);
   }
  }
 }
 return {budgets,betas,rows,thresholds,witnesses};
}
