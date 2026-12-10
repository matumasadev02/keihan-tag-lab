import assert from 'node:assert/strict';
import {test} from 'node:test';
import {aggregatePairedComparison} from './paired-metrics.mjs';

// Shape copied from the saved #357 comparison; result records use engine output fields.
function normal({reason='cap',winner='A'}={}){
  const innings=[{inning:'i1',kind:'normal',reason,terminal:2100,L:1800,T:1800,score:null,captureTeams:[]}];
  return {kind:'normal',reason:'completed-cycle',history:['B','A'],winner,innings,
    timeline:[{kind:'settlement',inning:'i1',at:2130,status:'settled'}]};
}
function normalMany(reasons){return {kind:'normal',reason:'completed-cycle',history:['B','A'],winner:'A',
  innings:reasons.map((reason,index)=>({inning:`i${index}`,kind:'normal',reason,terminal:2100,L:1800,T:1800,score:null,captureTeams:[]})),
  timeline:reasons.map((_,index)=>({kind:'settlement',inning:`i${index}`,at:2130,status:'settled'}))};}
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

test('leave-one-pair-out ranges use each side actual inning denominator and omit pending pairs',()=>{
  const make=(seed,a,b)=>({teamCount:2,seed,encounter:'verified',sides:{baseline:completed(normalMany(a),seed),treatment:completed(normalMany(b),seed)}});
  const source={experiment:'sensitivity-fixture',pairs:[
    make(0,['cap','cap'],['capture','capture','cap']),
    make(1,['capture','cap','cap','cap'],['cap','cap']),
    make(2,['capture','capture'],['capture','cap','cap','cap','cap']),
    pair(3,completed(normal(),3),{status:'pending',run:{scenario:{teamCount:2,seed:3,encounter:'verified'},result:{kind:'review-required',innings:[],timeline:[]}}})
  ]};
  const both=aggregatePairedComparison(source).byTeamCount['2'].bothNormal;
  const capture=both.leaveOnePairOut.captureRateDifference;
  assert.equal(capture.eligiblePairs,3);
  assert.equal(capture.validDeletions,3);
  assert.deepEqual(capture.min.excludedScenario,{teamCount:2,seed:0,encounter:'verified'});
  assert.deepEqual(capture.min.denominatorBySide,{baseline:6,treatment:7});
  assert.ok(Math.abs(capture.min.value-(1/7-3/6))<1e-15);
  assert.deepEqual(capture.max.excludedScenario,{teamCount:2,seed:2,encounter:'verified'});
  assert.deepEqual(capture.max.denominatorBySide,{baseline:6,treatment:5});
  assert.ok(Math.abs(capture.max.value-(2/5-1/6))<1e-15);
  assert.ok(both.leaveOnePairOut.capRateDifference.min.value<0);
  assert.ok(both.leaveOnePairOut.capRateDifference.max.value>0);
});

test('leave-one-pair-out returns null when fewer than two eligible pairs remain',()=>{
  const source={experiment:'one-pair',pairs:[pair(0,completed(normal(),0),completed(normal(),0))]};
  const sensitivity=aggregatePairedComparison(source).byTeamCount['2'].bothNormal.leaveOnePairOut;
  assert.deepEqual(sensitivity.captureRateDifference,{eligiblePairs:1,validDeletions:0,min:null,max:null});
});
