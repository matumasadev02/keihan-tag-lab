import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {actions,kernel,split,roots,edges,enumerate,configs,deterministic,limits} from "../experiments/three-team-agreement-reachability/solve.mjs";
import {profiles,terminal} from "../experiments/three-team-continuation/solve.mjs";
import {kernelSensitivity} from "../experiments/three-team-incentive-sensitivity/solve.mjs";
import {shortKernel} from "../experiments/three-team-short-cycle/solve.mjs";
const read=p=>JSON.parse(readFileSync(new URL(p,import.meta.url),"utf8")).rows;
const saved=()=>["results","B19-M0-M1","B19-M2"].flatMap(n=>read("../experiments/three-team-agreement-reachability/"+n+".json"));
const sum=a=>a.reduce((s,x)=>s+x,0);
const cfg=(B,model,share)=>configs([B]).find(c=>c.model===model&&c.share===share);
function aggregate(es){const m={};for(const e of es){const k=JSON.stringify([e.L,e.c]);m[k]=(m[k]??0)+e.w;}return m;}
function independent(i,a,mode,cap){
 const h=[0,1,2].filter(j=>j!==i),rates={low:[1,2,1,2],symmetric:[2,4,2,4],asymmetric:[2,4,4,6],high:[4,6,4,6]}[mode],counts={};
 for(let x=0;x<8;x++)for(let y=0;y<8;y++)for(let z=0;z<(cap===2?8:1);z++)for(let v=0;v<(cap===2?8:1);v++)for(let coin=0;coin<2;coin++){
  let L=cap,c=null,hit=[];for(const [t,u,w] of (cap===2?[[1,x,y],[2,z,v]]:[[1,x,y]])){hit=h.filter((j,k)=>a[j]>=(cap===1?1:t===1?2:1)&&(k?w:u)<rates[2*k+a[i]]);if(hit.length){L=t;c=hit.length===1?hit[0]:hit[coin];break;}}
  const key=JSON.stringify([L,c,hit]);counts[key]=(counts[key]??0)+(cap===1?64:1);
 }
 return counts;
}
test("kernel exact capture sets and zero-share marginal",()=>{
 for(const cap of [1,2])for(const i of [0,1,2])for(const mode of ["low","symmetric","asymmetric","high"])for(const a of actions(i,cap)){
  const x=kernel(i,a,mode,cap);assert.deepEqual(Object.fromEntries(x.map(e=>[JSON.stringify([e.L,e.c,e.hit]),e.w])),independent(i,a,mode,cap));
  assert.deepEqual(aggregate(x),aggregate(cap===1?shortKernel(i,a,mode,1):kernelSensitivity(i,a,mode)));if(cap===2)assert.deepEqual(actions(i,cap),profiles(i));
 }
});
test("integer sharing, equal simultaneous and attribution are separate",()=>{
 for(const Q of [30,60])for(const share of [0,2,3,5])for(const i of [0,1,2]){const [j,k]=[0,1,2].filter(x=>x!==i);for(const c of [j,k]){
  for(const hit of [[c],[j,k]])for(const rule of ["attributed","equal"]){
   const H=split(Q,share,i,c,hit,rule);assert.equal(sum(H),Q);assert.equal(H[i],0);assert.equal(H[c],hit.length===2&&rule==="equal"?Q/2:Q*(10-share)/10);assert.ok(H.every(Number.isInteger));
  }
  assert.deepEqual(split(Q,share,i,null,[],"attributed"),[0,0,0]);
 }}
 const c={...cfg(13,"M0",2),simultaneous:"equal"},s=roots(c)[0],a=[0,2,2];
 const e=edges(c,s,a);for(const x of e.filter(x=>x.hit.length===2)){assert.equal(x.state.i,x.c);assert.deepEqual(x.gain,[0,30,30]);}
 assert.deepEqual(split(60,0,0,1,[1,2],"equal"),[0,30,30]);assert.deepEqual(split(60,0,0,1,[1],"equal"),[0,60,0]);assert.throws(()=>split(60,2,0,0,[0],"attributed"));
 const zero=cfg(16,"M2",0);const short={t:2,i:2,n:[2,2,1],R:[60,60,40],H:[60,60,60],P:[3,3,2],cap:1};
 const out=edges(zero,short,[1,1,1]);assert.ok(out.every(x=>x.terminal&&x.terminal.t===0&&x.terminal.P.every(p=>p===3)));assert.ok(out.every(x=>x.c===null?sum(x.gain)===0:sum(x.gain)===30));for(const x of out)assert.equal(sum(terminal(x.terminal.n,x.terminal.R,x.terminal.H,"roleRank").map(Number)),18);
});
test("guard failures are explicit and do not return complete values",()=>{
 const c=cfg(13,"M0",0);
 for(const [k,v,reason] of [["states",3,"states"],["edges",1,"edges"],["rssMiB",1,"rss"],["ms",1,"time"]]){let tick=0;const x=enumerate(c,{budget:{...limits,[k]:v},rss:()=>2,clock:()=>k==="ms"?tick++:0});assert.equal(x.status,"unresolved");assert.equal(x.reason,reason);assert.equal(x.countsAreLowerBounds,true);}
});
test("saved zero-share counts match 3B and initial grid structure",()=>{
 const rows=saved(),old=["baseline-captor","cycle-uniform"].flatMap(n=>read("../experiments/three-team-incentive-sensitivity/"+n+".json")).concat([13,16,19].flatMap(B=>read("../experiments/three-team-short-cycle/B"+B+".json")));
 let matched=0;for(const x of rows.filter(x=>x.share===0)){const y=old.find(y=>y.B===x.B&&y.mode===x.mode&&y.bonus===x.bonus&&y.objective==="roleRank"&&y.selection==="wait"&&(x.model==="M0"?y.policy==="baseline"&&y.priority==="captor":x.model==="M1"?y.policy==="cycle-captor"&&y.priority==="uniform":y.policy==="short-tail"&&y.priority==="uniform"&&y.reward==="prorated"));if(y){assert.equal(x.states,y.states);matched++;}}
 assert.equal(matched,8);assert.equal(rows.length,36);assert.ok(rows.every(x=>x.status==="complete"&&x.states===x.expanded&&x.states+x.terminalStates<=limits.states&&x.edges<=limits.edges&&sum(Object.values(x.depthCounts))===x.states));
});

test("B13 zero-share complete transition graph matches independent legacy recurrence",()=>{
 for(const model of ["M0","M1","M2"]){
  const c=cfg(13,model,0),queue=roots(c),seen=new Set(),term=new Set(),key=x=>JSON.stringify([x.t,x.i,x.n,x.R,x.H,x.cap,x.P]),tk=x=>JSON.stringify([x.t,x.n,x.R,x.H,x.P]);
  function fold(es){const map={};for(const o of es){const k=JSON.stringify([o.L,o.c,o.state?key(o.state):tk(o.terminal),Boolean(o.state)]);map[k]=(map[k]??0)+o.w;}return map;}
  while(queue.length){
   const s=queue.pop(),k=key(s);if(seen.has(k))continue;seen.add(k);
   for(const a of actions(s.i,s.cap)){
    const expected=[],h=[0,1,2].filter(j=>j!==s.i);
    for(const o of shortKernel(s.i,a,c.mode,s.cap)){
     const n=s.n.map((v,j)=>v+Number(j===s.i)),R=s.R.map((v,j)=>v+(j===s.i?20*o.L+(o.c===null&&a[j]?10*s.cap:0):0)),H=s.H.map((v,j)=>v+(j===o.c?30*s.cap:0)),P=s.P.map((v,j)=>v+(j===s.i?s.cap:0)),t=s.t-o.L-1,N=sum(n);
     const cap=model==="M0"?(t>=3?2:0):N%3?s.cap:t>=9?2:model==="M2"&&t>=6?1:0;
     const next={t,n,R,H,P,cap};
     if(!cap){expected.push({...o,w:2*o.w,terminal:next});term.add(tk(next));continue;}
     const available=h.filter(j=>n[j]===(model==="M0"?0:Math.floor(N/3))),candidate=available.length?available:h,choices=model==="M0"&&candidate.includes(o.c)?[o.c]:candidate;
     for(const i of choices){const state={...next,i};expected.push({...o,w:2*o.w/choices.length,state});if(!seen.has(key(state)))queue.push(state);}
    }
    assert.deepEqual(fold(edges(c,s,a)),fold(expected));
   }
  }
  const x=saved().find(x=>x.B===13&&x.model===model&&x.share===0);assert.equal(seen.size,x.states);assert.equal(term.size,x.terminalStates);
 }
});
