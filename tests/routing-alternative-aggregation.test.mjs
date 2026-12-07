import test from "node:test";
import assert from "node:assert/strict";
import {aggregateSlices,summarizeRows} from "../experiments/routing-alternative-evaluation/aggregate.mjs";
const stations=["C","A","B"],pairs=["A","B","C"].flatMap(origin=>["A","B","C"].filter(destination=>destination!==origin).map(destination=>({origin,destination})));
const rows=pairs.map((p,i)=>({...p,baselineSeconds:10,alternatives:1,bestDelaySeconds:[0,1,2,30,40,50][i],attempted:1,omitted:0,unreachableExclusions:0}));
function report(offset,count,extra={}){
 const slice=rows.slice(offset,offset+count);
 return {status:"unadopted experimental comparison",name:"ALL",options:{horizon:120,seed:1},startTime:0,maxExclusions:16,offset,count,totalPairs:6,rows:slice,metrics:summarizeRows(slice),...extra};
}
test("pool rows by index and recompute quantiles instead of averaging slice medians",()=>{
 const r=aggregateSlices(stations,[report(2,4),report(0,2)],{requireComplete:true});
 assert.equal(r.complete,true);assert.equal(r.coveredPairs,6);assert.equal(r.metrics.bestDelaySeconds.p50,2);
 assert.equal(r.metrics.bestDelaySeconds.p90,50);assert.deepEqual(r.rows,rows);
 assert.equal(r.byOrigin[0].metrics.pairs,2);
});
test("partial coverage is explicitly marked, strict complete refuses it",()=>{
 const r=aggregateSlices(stations,[report(2,2)]);
 assert.equal(r.complete,false);assert.deepEqual(r.missingOffsets,[0,1,4,5]);
 assert.throws(()=>aggregateSlices(stations,[report(2,2)],{requireComplete:true}),/incomplete/);
});
test("reject overlap, mixed scenario, wrong order, invalid counts and false summaries",()=>{
 assert.throws(()=>aggregateSlices(stations,[report(0,2),report(1,2)]),/duplicate/);
 assert.throws(()=>aggregateSlices(stations,[report(0,2),report(2,2,{name:"RHK"})]),/mixed/);
 assert.throws(()=>aggregateSlices(stations,[report(0,2,{rows:[rows[1],rows[0]]})]),/order/);
 const bad=[{...rows[0],alternatives:2}];
 assert.throws(()=>aggregateSlices(stations,[report(0,1,{rows:bad,metrics:summarizeRows(bad)})]),/inconsistent/);
 assert.throws(()=>aggregateSlices(stations,[report(0,2,{metrics:{}})]),/metrics/);
});
test("unreachable baseline and reachable-with-no-alternative remain distinct",()=>{
 const no=[{...rows[0],baselineSeconds:null,alternatives:0,bestDelaySeconds:null,attempted:0},{...rows[1],alternatives:0,bestDelaySeconds:null,unreachableExclusions:1}];
 const r=aggregateSlices(stations,[report(0,2,{rows:no,metrics:summarizeRows(no)})]);
 assert.equal(r.metrics.baselineReachable,1);assert.equal(r.metrics.alternativeReachable,0);
 assert.equal(r.metrics.bestDelaySeconds.p50,null);
});
