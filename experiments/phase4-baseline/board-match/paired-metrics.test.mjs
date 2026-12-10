import assert from 'node:assert/strict';
import {test} from 'node:test';
import {aggregatePairedComparison} from './paired-metrics.mjs';

// Shape copied from the saved #357 comparison; result records use engine output fields.
function normal({reason='cap',winner='A'}={}){
  const innings=[{inning:'i1',kind:'normal',reason,terminal:2100,L:1800,T:1800,score:null,captureTeams:[]}];
  return {kind:'normal',reason:'completed-cycle',history:['B','A'],winner,innings,
    timeline:[{kind:'settlement',inning:'i1',at:2130,status:'settled'}]};
}
function pair(seed,baseline,treatment){return {teamCount:2,seed,encounter:'verified',sides:{baseline,treatment}};}
const completed=(result,seed)=>({status:'completed',run:{scenario:{teamCount:2,seed,encounter:'verified'},result}});

test('paired metrics count both-normal outcomes and innings, and isolate asymmetric exclusions',()=>{
  const source={experiment:'phase4-b59-plus-closed-physical-stops-v1',pairs:[
    pair(0,completed(normal({reason:'capture'}),0),completed(normal({reason:'cap',winner:'B'}),0)),
    pair(1,completed(normal(),1),{status:'pending',run:{scenario:{teamCount:2,seed:1,encounter:'verified'},result:{kind:'review-required',reason:'safety-stop',innings:[],timeline:[]}}}),
    pair(2,{status:'failure',error:{name:'Error'}},completed(normal(),2))
  ]};
  const metrics=aggregatePairedComparison(source).byTeamCount['2'];
  assert.equal(metrics.sides.baseline.statusCounts.completed,2);
  assert.equal(metrics.sides.treatment.statusCounts.pending,1);
  assert.equal(metrics.sides.baseline.statusCounts.failure,1);
  assert.equal(metrics.bothNormal.matches,1);
  assert.deepEqual(metrics.bothNormal.innings,{baseline:{captureInnings:1,timeoutInnings:0},treatment:{captureInnings:0,timeoutInnings:1}});
  assert.equal(metrics.bothNormal.delta.captureInningsPerMatch.value,-1);
  assert.equal(metrics.bothNormal.ratesBySide.baseline.capture.value,1);
  assert.equal(metrics.bothNormal.ratesBySide.treatment.timeout.value,1);
  assert.equal(aggregatePairedComparison(source).mismatchedOutcomes.length,1);
  assert.deepEqual(aggregatePairedComparison(source).excludedPairs.map(x=>[x.baselineStatus,x.treatmentStatus]),[['completed','pending'],['failure','completed']]);
});

test('rejects duplicate or malformed scenario pairs instead of silently joining them',()=>{
  const p=pair(0,completed(normal(),0),completed(normal(),0));
  assert.throws(()=>aggregatePairedComparison({experiment:'x',pairs:[p,p]}),/duplicate scenario/);
  assert.throws(()=>aggregatePairedComparison({experiment:'x',pairs:[{...p,sides:{baseline:p.sides.baseline}}]}),/missing treatment at index 0 side/);
});
