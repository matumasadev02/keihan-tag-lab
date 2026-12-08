import test from "node:test";
import assert from "node:assert/strict";
import {nextM1,independentAllocation,rankM1} from "../experiments/three-team-d021-contract/contract.mjs";
import {emptyLedger,settleWithBC} from "../engine/adjudication/adjudicate.mjs";
const teams=["A","B","C"];
test("D021 A: complete-cycle reservation and no consecutive runner; no capture priority",()=>{
 const x={teams,remaining:30n,worst:10n};
 assert.deepEqual(nextM1({...x,history:[]}).candidates,teams);
 assert.equal(nextM1({...x,history:[],remaining:29n}).kind,"hold");
 assert.deepEqual(nextM1({...x,history:["A"],remaining:20n}).candidates,["B","C"]);
 assert.equal(nextM1({...x,history:["A"],remaining:19n}).kind,"hold");
 assert.deepEqual(nextM1({...x,history:["A","B"],remaining:10n}).candidates,["C"]);
 assert.equal(nextM1({...x,history:["A","B","C"],remaining:29n}).kind,"normal-end");
 assert.deepEqual(nextM1({...x,history:["A","B","C"]}).candidates,["A","B"]);
 assert.equal(nextM1({...x,history:["A","B","C"],stop:true}).kind,"hold");
 assert.throws(()=>nextM1({...x,history:["A","B","C","C"]}));
});
function source(hits,overrides={}){
 const cfg={inning:"i",s:0,T:100,W:10,V:5,now:115,closedThrough:110,hard:200,stop:null,runner:"A",hunters:["B","C"],systemActors:["S"],mainPlan:[],...overrides};
 const raw=hits.map((actor,i)=>({gate:true,inning:"i",id:"e"+i,seq:i+1,tick:50,receipt:50,verdict:"verified",resolvedAt:50,kind:"capture",target:null,actor}));
 return settleWithBC({match:"m",revision:"r",config:cfg,raw,ledger:emptyLedger()});
}
test("D021 C/D: actual D020 settled capture set, exact odd Q split, no partner award",()=>{
 for(const [hits,points] of [[["B"],{A:0n,B:15n*2n,C:0n}],[["C"],{A:0n,B:0n,C:30n}],[["B","C"],{A:0n,B:15n,C:15n}],[[],{A:0n,B:0n,C:0n}]]){
 const r=independentAllocation({teams,runner:"A",source:source(hits),Q:15n});assert.equal(r.kind,"candidate-only");assert.deepEqual(r.pointsTwice,points);assert.deepEqual(r.captureTeams,hits);
 }
 assert.deepEqual(independentAllocation({teams,runner:"A",source:source(["C","B"]),Q:15n}).pointsTwice,{A:0n,B:15n,C:15n});
 for(const s of [source(["B"],{now:60,closedThrough:50}),source(["B"],{stop:{kind:"safety",tick:50}})])assert.equal(independentAllocation({teams,runner:"A",source:s,Q:15n}).kind,"hold");
});
test("D021 B: exact role average order and ties; incomplete/exception hold",()=>{
 const huge=2n**60n,x={teams,history:["A","B","C","A","C","B"],normal:true,runnerTotals:{A:huge,B:huge-1n,C:huge},hunterTotals:{A:0n,B:2n,C:1n}};
 assert.deepEqual(rankM1(x).groups,[["C"],["A","B"]]);
 assert.equal(rankM1({...x,normal:false}).kind,"hold");
 assert.equal(rankM1({...x,history:["A","B"]}).kind,"hold");
});
