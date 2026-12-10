import assert from 'node:assert/strict';
import {loadBoardInput} from '../../../engine/phase4-baseline/board-input.mjs';
import {createBoardMatch} from '../../../engine/phase4-baseline/board-match.mjs';
import {competitionStations,scheduleOptions,clock} from './run.mjs';

// Focused G5 regression on the actual 59-station synthetic board. The fixtures
// contain no scored mission effects, so this checks settlement evidence and
// D019/D021 base-score totals; it makes no claim about resource scoring.
const board=loadBoardInput({scheduleOptions,competitionStations});
const starts={runner:'kh_yodoyabashi',hunters:['kh_temmabashi','hk_osaka_umeda']};
const facilities=[...starts.hunters,starts.runner,'kh_kitahama'];
const run=createBoardMatch({board,clock,starts,facilities,K:8,Q:16});

function checkSettlements(result,teamCount){
  const entries=result.timeline.filter(e=>e.kind==='settlement');
  assert.equal(entries.length,result.innings.length);
  assert.deepEqual(entries.map(e=>e.status),Array(result.innings.length).fill('settled'));
  assert.equal(result.ledger.settlements.length,result.innings.length);
  assert.deepEqual(result.ledger.corrections,[]);
  assert.deepEqual(result.ledger.appliedEffects,[]);
  const teams=['A','B','C'].slice(0,teamCount);
  for(const [index,inning] of result.innings.entries()){
    const entry=entries[index],settlement=result.ledger.settlements[index];
    assert.equal(entry.inning,inning.inning);
    assert.equal(settlement.match,'board-p01');
    assert.equal(settlement.inning,inning.inning);
    assert.equal(settlement.payload.revision,'r1');
    assert.deepEqual(settlement.payload.effects,[]);
    assert.deepEqual(settlement.payload.result,{
      kind:inning.kind,reason:inning.reason,terminal:inning.terminal,L:inning.L,T:inning.T,
      score:inning.score,captureTeams:inning.captureTeams,main:inning.main,sub:inning.sub
    });
    assert.ok(teams.includes(inning.runner));
  }
}

const pair=run({teamCount:2,seed:1024,encounter:'verified'}).result;
assert.equal(pair.kind,'normal');
assert.deepEqual(pair.innings.map(({reason,L,runner,hunter,score})=>({reason,L,runner,hunter,score})),[
  {reason:'cap',L:1800,runner:'A',hunter:'B',score:{runner:'1/1',hunter:'0/1'}},
  {reason:'capture',L:220,runner:'B',hunter:'A',score:{runner:'11/90',hunter:'79/90'}}
]);
assert.equal(pair.winner,'A');
checkSettlements(pair,2);

const cycle=run({teamCount:3,seed:0,encounter:'verified'}).result;
assert.equal(cycle.kind,'normal');
assert.deepEqual(cycle.innings.map(({reason,L,runner,hunters,captureTeams,allocation})=>({reason,L,runner,hunters,captureTeams,allocation})),[
  {reason:'capture',L:1495,runner:'B',hunters:['A','C'],captureTeams:['C'],allocation:{A:'0',B:'0',C:'9760'}},
  {reason:'cap',L:1800,runner:'C',hunters:['A','B'],captureTeams:[],allocation:{A:'0',B:'0',C:'0'}},
  {reason:'cap',L:1800,runner:'A',hunters:['B','C'],captureTeams:[],allocation:{A:'0',B:'0',C:'0'}}
]);
assert.deepEqual(cycle.runnerTotals,{A:'28800',B:'23920',C:'28800'});
assert.deepEqual(cycle.hunterTotals,{A:'0',B:'0',C:'9760'});
assert.deepEqual(cycle.rankGroups,[['C'],['A'],['B']]);
checkSettlements(cycle,3);

// A later readiness failure preserves the earlier completed evidence and scores,
// while keeping the match result unranked.
const partialPair=run({teamCount:2,seed:1024,encounter:'verified',readiness:[true,false]}).result;
assert.equal(partialPair.kind,'blocked');
assert.equal(partialPair.winner,null);
assert.equal(partialPair.innings.length,1);
assert.deepEqual(partialPair.ledger.settlements,pair.ledger.settlements.slice(0,1));
assert.deepEqual(partialPair.ledger.appliedEffects,[]);
assert.equal(partialPair.timeline.filter(e=>e.kind==='settlement').length,1);

const partialCycle=run({teamCount:3,seed:0,encounter:'verified',readiness:[true,true,false]}).result;
assert.equal(partialCycle.kind,'blocked');
assert.equal(partialCycle.rankGroups,null);
assert.equal(partialCycle.innings.length,2);
assert.deepEqual(partialCycle.ledger.settlements,cycle.ledger.settlements.slice(0,2));
assert.deepEqual(partialCycle.runnerTotals,{A:'0',B:'23920',C:'28800'});
assert.deepEqual(partialCycle.hunterTotals,{A:'0',B:'0',C:'9760'});
assert.equal(partialCycle.timeline.filter(e=>e.kind==='settlement').length,2);

console.log('59-station G5 scoring/settlement cross-checks passed');
