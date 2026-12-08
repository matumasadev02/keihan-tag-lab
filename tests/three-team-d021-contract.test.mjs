import test from "node:test";
import assert from "node:assert/strict";
import {nextM1,independentAllocation,rankM1} from "../experiments/three-team-d021-contract/contract.mjs";
import {emptyLedger,settleWithBC,correct,remaining} from "../engine/adjudication/adjudicate.mjs";
const teams=["A","B","C"],scope={match:"m",inning:"i",revision:"r"};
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
function source(hits,overrides={},ledger=emptyLedger(),match="m"){
 const cfg={inning:"i",s:0,T:100,W:10,V:5,now:115,closedThrough:110,hard:200,stop:null,runner:"A",hunters:["B","C"],systemActors:["S"],mainPlan:[],...overrides};
 const raw=hits.map((actor,i)=>({gate:true,inning:"i",id:"e"+i,seq:i+1,tick:50,receipt:50,verdict:"verified",resolvedAt:50,kind:"capture",target:null,actor}));
 return settleWithBC({match,revision:"r",config:cfg,raw,ledger});
}
test("D021 C/D: actual D020 settled capture set, exact odd Q split, no partner award",()=>{
 for(const [hits,points] of [[["B"],{A:0n,B:15n*2n,C:0n}],[["C"],{A:0n,B:0n,C:30n}],[["B","C"],{A:0n,B:15n,C:15n}],[[],{A:0n,B:0n,C:0n}]]){
 const r=independentAllocation({...scope,teams,runner:"A",source:source(hits),Q:15n});assert.equal(r.kind,"candidate-only");assert.deepEqual(r.pointsTwice,points);assert.deepEqual(r.captureTeams,hits);
 }
 assert.deepEqual(independentAllocation({...scope,teams,runner:"A",source:source(["C","B"]),Q:15n}).pointsTwice,{A:0n,B:15n,C:15n});
 for(const s of [source(["B"],{now:60,closedThrough:50}),source(["B"],{stop:{kind:"safety",tick:50}})])assert.equal(independentAllocation({...scope,teams,runner:"A",source:s,Q:15n}).kind,"hold");
});
test("D021 B: exact role average order and ties; incomplete/exception hold",()=>{
 const huge=2n**60n,x={teams,history:["A","B","C","A","C","B"],normal:true,runnerTotals:{A:huge,B:huge-1n,C:huge},hunterTotals:{A:0n,B:2n,C:1n}};
 assert.deepEqual(rankM1(x).groups,[["C"],["A","B"]]);
 assert.equal(rankM1({...x,normal:false}).kind,"hold");
 assert.equal(rankM1({...x,history:["A","B"]}).kind,"hold");
});

test("D021 review: actual correction retry and two-team result are held; unrelated correction does not block",()=>{
 const first=source(["B"]),x={...scope,teams,runner:"A",Q:15n};
 assert.equal(first.kind,"settled");
 const corrected=correct(first.ledger,{match:"m",inning:"i",revision:"r2",supersedes:"r",reason:"late-audit",evidenceRef:"audit",proposedResult:{note:"review"}});
 const retry=source(["B"],{},corrected);assert.equal(retry.kind,"settled");assert.equal(retry.duplicate,true);
 assert.deepEqual(independentAllocation({...x,source:retry}),{kind:"hold"});
 const other=source(["B"],{},corrected,"other");assert.equal(other.kind,"settled");assert.equal(independentAllocation({...x,match:"other",source:other}).kind,"candidate-only");
 const two=source(["B"],{hunters:["B"]});assert.equal(two.kind,"settled");assert.notEqual(two.result.score,null);assert.deepEqual(independentAllocation({...x,source:two}),{kind:"hold"});
 for(const bad of [{...first,ledger:undefined},{...first,result:{...first.result,captureTeams:["C"]}},{...first,ledger:{...first.ledger,settlements:[]}}])assert.deepEqual(independentAllocation({...x,source:bad}),{kind:"hold"});
 assert.deepEqual(independentAllocation({...x,revision:"wrong",source:first}),{kind:"hold"});
 const cap=source([]),badResult={...cap.result,L:cap.result.T-1};
 const badCap={...cap,result:badResult,ledger:{...cap.ledger,settlements:cap.ledger.settlements.map(s=>({...s,payload:{...s.payload,result:badResult}}))}};
 assert.deepEqual(independentAllocation({...x,source:badCap}),{kind:"hold"});
});
test("D021 review: negative real-time reserve, zero boundaries and deterministic tie order",()=>{
 const x={teams,worst:10n},negative=BigInt(remaining(100,100,20,10));assert.equal(negative,-30n);
 for(const history of [[],["A"],["A","B","C"]])assert.deepEqual(nextM1({...x,history,remaining:negative}),{kind:"hold",candidates:[]});
 for(const history of [[],["A"]])assert.equal(nextM1({...x,history,remaining:0n}).kind,"hold");
 assert.equal(nextM1({...x,history:["A","B","C"],remaining:0n}).kind,"normal-end");
 assert.throws(()=>nextM1({...x,history:["A","B","A"],remaining:30n}));
 const t=["a","B","c"],totals={a:0n,B:0n,c:0n};
 assert.deepEqual(nextM1({teams:t,history:[],remaining:30n,worst:10n}).candidates,["B","a","c"]);
 assert.deepEqual(rankM1({teams:t,history:t,runnerTotals:totals,hunterTotals:totals,normal:true}).groups,[["B","a","c"]]);
});
