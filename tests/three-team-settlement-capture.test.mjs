import test from "node:test";
import assert from "node:assert/strict";
import {emptyLedger,settleWithBC,correct} from "../engine/adjudication/adjudicate.mjs";
import {emptyCaptureLedger,settleCapturePool} from "../experiments/three-team-settlement-contract/capture.mjs";
const config={inning:"i1",s:0,T:100,W:10,V:5,now:115,closedThrough:110,hard:200,stop:null,runner:"R",hunters:["H1","H2"],systemActors:["S"],mainPlan:[]};
const ev=(seq,t,actor)=>({gate:true,inning:"i1",id:"e"+seq,seq,tick:t,receipt:t,verdict:"verified",resolvedAt:t,kind:"capture",target:null,actor});
const adjudicate=(raw,overrides={})=>settleWithBC({match:"m",revision:"r1",config:{...config,...overrides},raw,ledger:emptyLedger()});
const input=(source,policy={},overrides={})=>({match:"m",inning:"i1",revision:"r1",roles:{runner:"R",hunters:["H1","H2"]},policy:{version:"synthetic-v1",share:0,simultaneous:"attributed",Q:60,coin:null,...policy},source,adjudicationLedger:source.ledger,ledger:emptyCaptureLedger(),...overrides});
const points=r=>r.ledger.records[0].allocations.map(x=>x.points);
test("C01/C03 actual D020 single capture, fixed sharing and role separation",()=>{
 const s=adjudicate([ev(1,50,"H1")]);assert.equal(s.kind,"settled");assert.deepEqual(s.result.captureTeams,["H1"]);
 for(const [share,p] of [[0,[0,60,0]],[2,[0,48,12]],[3,[0,42,18]]]){
 const r=settleCapturePool(input(s,{share}));assert.deepEqual(points(r),p);assert.equal(r.ledger.records[0].captor,"H1");
 }
});
test("C02/C14 same-tick dual capture, equal split, stable explicit draw and order",()=>{
 const s=adjudicate([ev(1,50,"H2"),ev(2,50,"H1")]);assert.deepEqual(s.result.captureTeams,["H1","H2"]);
 for(const share of [0,2,3,5])for(const coin of [0,1]){
 const x=input(s,{share,simultaneous:"equal",coin}),r=settleCapturePool(x);assert.deepEqual(points(r),[0,30,30]);assert.equal(r.ledger.records[0].captor,["H1","H2"][coin]);
 assert.deepEqual(settleCapturePool({...x,roles:{runner:"R",hunters:["H2","H1"]}}),r);assert.deepEqual(settleCapturePool(x),r);
 }
});
test("C04/C05 replay is idempotent, conflicting policy/revision fails closed",()=>{
 const s=adjudicate([ev(1,50,"H1")]),x=input(s),r=settleCapturePool(x),retry=settleCapturePool({...x,ledger:r.ledger});
 assert.equal(retry.duplicate,true);assert.deepEqual(retry.emitted,[]);assert.deepEqual(retry.ledger,r.ledger);
 const conflict=settleCapturePool({...x,ledger:r.ledger,policy:{...x.policy,share:2}});assert.equal(conflict.kind,"review-required");assert.equal(conflict.why,"capture-pool-conflict");assert.deepEqual(conflict.ledger,r.ledger);
 assert.equal(settleCapturePool({...x,revision:"r2",ledger:r.ledger}).kind,"review-required");
});
test("C06/C07 pending, safety, cap and forged source cannot award capture points",()=>{
 const pending=adjudicate([],{now:100,closedThrough:99}),safety=adjudicate([ev(1,50,"H1")],{stop:{kind:"safety",tick:50}});
 for(const s of [pending,safety]){assert.notEqual(s.kind,"settled");const r=settleCapturePool(input(s));assert.equal(r.kind,"review-required");assert.equal(r.ledger.records.length,0);}
 const cap=adjudicate([ev(1,100,"H1")]);assert.equal(cap.kind,"settled");assert.equal(cap.result.reason,"cap");assert.deepEqual(points(settleCapturePool(input(cap))),[0,0,0]);
 const s=adjudicate([ev(1,50,"H1")]);const r=settleCapturePool(input({...s,result:{...s.result,captureTeams:["H2"]}}));assert.equal(r.why,"source-mismatch");assert.equal(r.ledger.records.length,0);
});
test("C10 pending correction holds the original score ledger",()=>{
 const s=adjudicate([ev(1,50,"H1")]),x=input(s),r=settleCapturePool(x),l=correct(s.ledger,{match:"m",inning:"i1",revision:"r2",supersedes:"r1",reason:"audit",evidenceRef:"synthetic",proposedResult:{note:"review"}});
 const held=settleCapturePool({...x,adjudicationLedger:l,ledger:r.ledger});assert.equal(held.why,"correction-pending");assert.deepEqual(held.ledger,r.ledger);assert.deepEqual(held.emitted,[]);
});
test("C12 non-scoring external context does not affect capture allocation",()=>{
 const s=adjudicate([ev(1,50,"H1")]),x=input(s);assert.deepEqual(settleCapturePool({...x,resourceBalance:100,routeCandidate:["x"]}),settleCapturePool(x));
});
