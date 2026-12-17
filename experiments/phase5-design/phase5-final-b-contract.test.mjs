import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {finalComparisonContract} from './phase5-final-b-contract.mjs';
import {planGroups,runGroup,settingsForCondition} from './phase5-b-pilot.mjs';
import {lockedPlan} from './phase5-final-b-preflight.mjs';
test('read-only comparison contract keeps reserved plan and locked execution',()=>{
 const c=finalComparisonContract();
 assert.equal(c.comparison,'B');
 assert.equal(c.replacesComparison,'A');
 assert.equal(c.authorization,false);
 assert.equal(c.finalLocked,true);
 assert.deepEqual(c.groups,lockedPlan().groups);
 assert.equal(c.expectedMatches,c.groups.length*4);
 assert.equal(c.expectedInnings,c.groups.reduce((s,g)=>s+4*g.teamCount,0));
 assert.equal(new Set(c.groups.map(g=>g.seed)).size,128);
 assert.equal(Object.keys(c.strata).length,60);
 const {contractHash,...value}=c;
 assert.equal(contractHash,createHash('sha256').update(JSON.stringify(value)).digest('hex'));
 assert.deepEqual(c,finalComparisonContract());
 assert.throws(()=>runGroup(c.groups[0]),/final locked/);
});
test('existing development settings match declared experimental constants',()=>{
 const c=finalComparisonContract(),r=c.research;
 for(const g of planGroups().filter(g=>g.seed===100054)){
   for(const condition of g.conditions){
     const s=settingsForCondition(g,condition),l=s.researchLoop;
     assert.equal(s.board.competitionStations.length,r.stations);
     assert.equal(s.clock.T,r.inningSeconds);
     assert.equal(s.clock.waitSeconds,r.waitSeconds);
     assert.equal(s.Q,r.Q);
     assert.equal(l.deadlineOffset-l.issueOffset,r.missionWindowSeconds);
     assert.equal(l.noticeOffset-l.issueOffset,r.noticeAfterIssueSeconds);
     assert.equal(l.missionMode,'M2a');
     assert.equal(l.runnerMode,r.runnerMode);
     assert.equal(l.catalogueMode,condition.catalogueMode);
     assert.equal(l.hunterMode,condition.hunterMode);
     assert.equal(l.maxPredictionStates,r.prediction.maxPredictionStates);
     assert.equal(l.aggregatePredictionContext,r.prediction.aggregatePredictionContext);
     assert.equal(l.maxCatalogueNodes,r.catalogueNodes);
     assert.equal(l.maxMetricNodes,r.metricNodes);
   }
 }
});
test('fixed family, normal gates and research score are explicit',()=>{
 const a=finalComparisonContract().analysis;
 assert.equal(a.primary.length,4);
 assert.equal(a.bootstrap.primaryCI,.9875);
 assert.equal(a.bootstrap.draws,20000);
 assert.equal(a.bootstrap.seed,80391);
 assert.equal(a.receipt.minimumCompleteSeeds,Math.ceil(.95*128));
 assert.equal(a.receipt.minimumNormalNumerator/a.receipt.minimumNormalDenominator,.95);
 assert.deepEqual(a.thresholds.catalogue,{issuedLowerStrictlyAbove:.05,achievedLowerAtLeast:-.05});
 assert.deepEqual(a.thresholds.hunter,{survivalUpperStrictlyBelow:-.005,pointsLowerStrictlyAbove:.1,survivalUpperAtMost:.005,pointsLowerAtLeast:-.1});
 assert.equal(a.score.twoTeamMultiplier,16);
 assert.equal(a.score.threeTeamDenominator,3600);
 assert.equal(a.thresholds.zeroDenominator,'hold');
});
