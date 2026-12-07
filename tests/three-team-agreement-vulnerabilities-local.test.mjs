import test from "node:test";
import assert from "node:assert/strict";
import {analyzeLocal} from "../experiments/three-team-agreement-vulnerabilities/local.mjs";
const actions=Array.from({length:8},(_,m)=>[0,1,2].map(i=>(m>>i)&1));
const policy=[[1,0],[1,0],[1,0]],win=actions.map(()=>[1,0,0]),rank=actions.map(()=>[1,.5,0]);
const make=payoffs=>({actions,policy,payoffs,win,rank,runner:1});
test("joint weak and strict improvements retain third-party effects",()=>{
 const p=actions.map(()=>[.5,.5,.5]);p[5]=[.6,.3,.6];p[3]=[.5,.6,.4];
 const r=analyzeLocal(make(p));assert.ok(r.pair.some(x=>x.strict&&x.bothHunters&&x.bothChanged&&x.delta[1]<0));assert.ok(r.pair.some(x=>!x.strict&&x.actors.join()==="0,1"));
 assert.equal(r.strongImpossible,"unknown");assert.equal(r.correlatedMixtures,"not-tested");
});
test("mixed baseline, third party policy and local kingmaking",()=>{
 const x=make(actions.map(()=>[.5,.5,.5]));x.policy=[[.5,.5],[1,0],[1,0]];
 x.win=actions.map(a=>a[2]?[0,1,0]:[1,0,0]);x.rank=actions.map(a=>a[2]?[.5,1,0]:[1,.5,0]);
 const r=analyzeLocal(x);assert.deepEqual(r.localImpossible,[2]);assert.ok(r.king.some(x=>x.actor===2&&x.action===1&&x.rankNeutral&&x.winDelta[0]===-1));assert.equal(r.pair.length,0);
});
test("noncartesian grid and invalid probability reject",()=>{
 const x=make(rank);assert.throws(()=>analyzeLocal({...x,actions:actions.slice(1)}));assert.throws(()=>analyzeLocal({...x,policy:[[.3,.3],[1,0],[1,0]]}));assert.throws(()=>analyzeLocal({...x,win:actions.map(()=>[1,1,0])}));
});
