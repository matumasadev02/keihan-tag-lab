import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {evaluate,configs,deterministic,action,shares} from "../experiments/three-team-agreement-fixed-policy/solve.mjs";
import {roots,edges,limits,sum} from "../experiments/three-team-agreement-reachability/solve.mjs";
import {terminal} from "../experiments/three-team-continuation/solve.mjs";
const read=p=>JSON.parse(readFileSync(new URL(p,import.meta.url),"utf8"));
const all=()=>[13,16,19].flatMap(B=>read("../experiments/three-team-agreement-fixed-policy/B"+B+".json").groups);
const near=(a,b)=>assert.ok(Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=1e-9,`${a} != ${b}`);
// Independent direct score propagation per share, no counterparty ledger.
function direct(c,share){
 const z={B:c.B,model:c.model,mode:c.mode,bonus:c.bonus,share,simultaneous:c.simultaneous};
 const q=Array.from({length:c.B},()=>new Map()),out={mass:0,R:[0,0,0],H:[0,0,0],roleRank:[0,0,0],roleWin:[0,0,0],sumRank:[0,0,0],sumWin:[0,0,0],innings:0,captures:0,active:0,unused:0};
 function add(s,p){const k=JSON.stringify(s),m=q[s.t],o=m.get(k);if(o)o.p+=p;else m.set(k,{s,p});}
 for(const s of roots(z))add(s,1/3);
 for(let t=c.B-1;t>=2;t--)for(const {s,p} of q[t].values()){
  const a=action(s,c.policy);out.innings+=p;
  for(const e of edges(z,s,a)){const w=p*e.w/16384;out.active+=w*e.L;out.captures+=w*Number(e.c!==null);if(e.state){add(e.state,w);continue;}
   const y=e.terminal;out.mass+=w;out.unused+=w*y.t;
   for(let j=0;j<3;j++){out.R[j]+=w*y.R[j]/20;out.H[j]+=w*y.H[j]/20;}
   for(const k of ["roleRank","roleWin","sumRank","sumWin"]){const u=terminal(y.n,y.R,y.H,k);for(let j=0;j<3;j++)out[k][j]+=w*Number(u[j])/12;}
  }
 }
 return out;
}
test("independent direct score propagation agrees for all B13 shares",()=>{
 for(const x of all().filter(x=>x.B===13))for(const y of x.rows){
  const d=direct(x,y.share);for(const k of ["R","H","roleRank","roleWin","sumRank","sumWin"])for(let j=0;j<3;j++)near(d[k][j],y[k][j]);
  for(const k of ["mass","innings","captures","active","unused"])near(d[k],x.physical[k]);
 }
});
test("zero share agrees with legacy fixed policy B16",()=>{
 const old=read("../experiments/three-team-continuation/results.json").rows;
 for(const x of all().filter(x=>x.B===16&&x.model==="M0"&&x.policy==="evade-both"))for(const k of ["roleRank","roleWin","sumRank","sumWin"]){
  const y=old.find(y=>y.B===16&&y.policy==="baseline"&&y.bonus===1&&y.mode===x.mode&&y.selection==="fixed"&&y.objective===k);assert.ok(y);
  for(let j=0;j<3;j++)near(y.utility[j],x.rows[0][k][j]);
  for(const p of ["mass","innings","captures","active","unused","unequal"])near(y.forward[p],x.physical[p]);
 }
});
test("saved paired invariants and fixed waiting control",()=>{
 const rows=all();assert.equal(rows.length,72);assert.equal(rows.reduce((s,x)=>s+x.states,0),359436);assert.equal(rows.reduce((s,x)=>s+x.edges,0),2818652);
 for(const x of rows){assert.equal(x.status,"complete");assert.deepEqual(x.rows.map(y=>y.share),shares);assert.ok(x.states+x.terminalStates<=limits.states&&x.edges<=limits.edges);near(x.physical.mass,1);
  for(const y of x.rows){near(sum(y.H),sum(x.physical.captorPoints));near(sum(y.roleRank),1.5);near(sum(y.roleWin),1);near(sum(y.roleSoloWin)+y.roleTieProbability,1);assert.ok(y.roleWinnerChange>=0&&y.roleWinnerChange<=1+1e-9);assert.ok(y.acrossRoleVariance<=x.rows[0].acrossRoleVariance+1e-9);for(let j=0;j<3;j++)near(y.H[j],x.physical.captorPoints[j]*(10-y.share)/10+y.partnerPoints[j]);if(x.policy.endsWith("waits"))near(sum(y.waitingPartnerPoints),sum(y.partnerPoints));else near(sum(y.waitingPartnerPoints),0);}
 }
 const x=rows.find(x=>x.B===16&&x.model==="M2"&&x.mode==="asymmetric"&&x.policy==="lower-waits");near(x.physical.captorPoints[0],0);near(x.rows[2].waitingPartnerPoints[0],1.9125);near(x.rows[3].roleWin[0],1/3);
});
test("resource guards produce unresolved instead of partial payoffs",()=>{
 const c=configs([13])[0];for(const [k,v,reason] of [["states",1,"states"],["edges",1,"edges"],["rssMiB",1,"rss"],["ms",1,"time"]]){
  let tick=0;const x=evaluate(c,{budget:{...limits,[k]:v},rss:()=>2,clock:()=>k==="ms"?tick++:0});assert.equal(x.status,"unresolved");assert.equal(x.reason,reason);assert.equal(x.countsAreLowerBounds,true);assert.equal(x.rows,undefined);
 }
});
