import assert from 'node:assert/strict';
import {runThreeCycle} from './three-cycle.mjs';
import {runInning} from './vertical-slice.mjs';
import {runClockedPair} from './clocked-pair.mjs';

const base={seed:42,K:8,Q:16};
const cap=runThreeCycle({...base,encounter:'denied'});
assert.equal(cap.kind,'normal');
assert.deepEqual([...cap.history].sort(),['A','B','C']);
assert.equal(cap.now,51);
assert.deepEqual(cap.rankGroups,[['A','B','C']]);
assert.deepEqual(cap.runnerTotals,{A:'192',B:'192',C:'192'});
assert.deepEqual(cap.hunterTotals,{A:'0',B:'0',C:'0'});
assert.equal(cap.ledger.settlements.length,3);
assert.deepEqual(runThreeCycle({...base,encounter:'denied'}),cap);
assert.ok(cap.draws.every((d,i)=>d.candidates.length===3-i&&d.candidates.includes(d.runner)));
assert.deepEqual(cap.timeline.filter(x=>x.kind==='start').map(x=>x.at),[2,19,36]);

// D034 readiness on the actual three-team cycle. The receipt timestamps are
// fixture inputs, not evidence of real-world authentication or safety.
const cycleTeams=['A','B','C'];
const cycleReceipts=(patches={})=>[0,17,34].flatMap((prepared,index)=>{
  const n=index+1,inning=`i${n}`,start=[2,19,36][index];
  return cycleTeams.map(team=>({team,matchId:'three-fixture',inning,version:'plan-1',trusted:true,
    status:'ready',issuedAt:prepared,receivedAt:prepared,validThrough:start,...(patches[inning]?.[team]??{})}));
});
const explicitReady=runThreeCycle({...base,encounter:'denied',readinessRecords:cycleReceipts()});
assert.equal(explicitReady.kind,'normal');
assert.deepEqual(explicitReady.timeline.filter(x=>x.kind==='start').map(x=>x.at),[2,19,36]);
assert.deepEqual(explicitReady.history,['B','C','A']);
assert.equal(explicitReady.ledger.settlements.length,3);
assert.deepEqual(explicitReady.runnerTotals,cap.runnerTotals);

const blockedAtSecondStart=(patches)=>runThreeCycle({...base,encounter:'denied',readinessRecords:cycleReceipts(patches)});
const assertSecondStartBlocked=(result,reason,stage='start',at=19)=>{
  assert.equal(result.kind,'blocked');
  assert.equal(result.reason,'readiness-missing');
  assert.equal(result.rankGroups,null);
  assert.deepEqual(result.history,['B']); // first role actually completed
  assert.equal(result.ledger.settlements.length,1);
  assert.deepEqual(result.ledger.settlements[0],explicitReady.ledger.settlements[0]);
  assert.deepEqual(result.runnerTotals,{A:'0',B:'192',C:'0'});
  assert.deepEqual(result.hunterTotals,explicitReady.hunterTotals);
  assert.deepEqual(result.timeline.at(-1),{kind:'readiness-missing',inning:'i2',at,stage,reason});
};
assertSecondStartBlocked(blockedAtSecondStart({i2:{B:{validThrough:18}}}),'missing-or-expired');
const withdrawal=(receivedAt)=>({team:'B',matchId:'three-fixture',inning:'i2',version:'plan-1',trusted:true,
  status:'withdrawn',issuedAt:18,receivedAt,validThrough:19});
const withWithdrawal=[...cycleReceipts(),withdrawal(19)];
assertSecondStartBlocked(runThreeCycle({...base,encounter:'denied',readinessRecords:withWithdrawal}),'withdrawn');
// A ready receipt visible at start does not undo a received withdrawal.
withWithdrawal.push({...withdrawal(19),status:'ready',issuedAt:19,receivedAt:19,validThrough:36});
assertSecondStartBlocked(runThreeCycle({...base,encounter:'denied',readinessRecords:withWithdrawal}),'withdrawn');

const withdrawalAfterStart=runThreeCycle({...base,encounter:'denied',readinessRecords:[...cycleReceipts(),withdrawal(20)]});
assert.equal(withdrawalAfterStart.kind,'normal');
assert.deepEqual(withdrawalAfterStart.history,['B','C','A']);
assert.equal(withdrawalAfterStart.ledger.settlements.length,3);
assert.deepEqual(withdrawalAfterStart,explicitReady);

// Old inning, version, and match records cannot fill a missing current B receipt.
const scopeRecords=cycleReceipts().filter(r=>r.inning!=='i2'||r.team!=='B');
scopeRecords.push(
  {team:'B',matchId:'three-fixture',inning:'i1',version:'plan-1',trusted:true,status:'ready',issuedAt:0,receivedAt:0,validThrough:60},
  {team:'B',matchId:'three-fixture',inning:'i2',version:'old-plan',trusted:true,status:'ready',issuedAt:17,receivedAt:17,validThrough:60},
  {team:'B',matchId:'other-match',inning:'i2',version:'plan-1',trusted:true,status:'ready',issuedAt:17,receivedAt:17,validThrough:60});
assertSecondStartBlocked(runThreeCycle({...base,encounter:'denied',readinessRecords:scopeRecords}),
  'missing-or-expired','candidate',17);

const dual=runThreeCycle({...base,hunterStart:'a',secondHunterStart:'a'});
assert.equal(dual.kind,'normal');
assert.ok(dual.innings.every(i=>i.reason==='capture'&&i.captureTeams.length===2&&i.L===0));
assert.ok(dual.innings.every(i=>i.hunters.every(h=>i.allocation[h]==='192')&&i.allocation[i.runner]==='0'));
assert.deepEqual(dual.rankGroups,[['A','B','C']]);
const single=runThreeCycle({...base,hunterStart:'a',secondHunterStart:'d'});
assert.equal(single.kind,'normal');
assert.ok(single.innings.every(i=>i.captureTeams.length===1&&i.L===0));
assert.ok(single.innings.every(i=>i.allocation[i.captureTeams[0]]==='384'&&
  i.hunters.filter(h=>!i.captureTeams.includes(h)).every(h=>i.allocation[h]==='0')));

const blocked=runThreeCycle({...base,deadline:50});
assert.equal(blocked.reason,'insufficient-cycle-reserve');
assert.equal(blocked.rankGroups,null);
assert.equal(blocked.ledger.settlements.length,0);
const partial=runThreeCycle({...base,encounter:'denied',readiness:[true,false,true]});
assert.equal(partial.rankGroups,null);
assert.equal(partial.ledger.settlements.length,1);
const stopped=runThreeCycle({...base,encounter:'denied',safetyAt:4});
assert.equal(stopped.rankGroups,null);
assert.equal(stopped.ledger.settlements.length,0);
assert.equal(stopped.timeline.filter(e=>e.kind==='start').length,1);
const held=runThreeCycle({...base,encounter:'unknown',hunterStart:'a',secondHunterStart:'a'});
assert.equal(held.kind,'review-required');
assert.equal(held.rankGroups,null);
assert.equal(held.ledger.settlements.length,0);

// Equal main notices to both hunters; no private teammate position in the projection.
const noticeRecords=[{inning:'i1',verified:true,kind:'continuity',through:4,receipt:4}];
const observed=runInning({seed:42,runner:'A',inning:'i1',teamCount:3,encounter:'denied',noticeRecords});
assert.deepEqual(observed.notices[0].recipients,['B','C']);
for(const h of ['B','C'])assert.ok(observed.decisionTrace.some(e=>e.team===h&&e.input.mainNotices.length>0));
assert.ok(observed.decisionTrace.filter(e=>e.team==='A').every(e=>e.input.mainNotices.length===0));

// #322 P3: direct early-capture absolute-clock replay, not just cap.
const early=runClockedPair({seed:42,encounter:'verified'});
assert.equal(early.kind,'normal');
assert.ok(early.innings.some(i=>i.reason==='capture'));
for(const i of early.innings.filter(i=>i.reason==='capture')){
  const start=early.timeline.find(e=>e.inning===i.inning&&e.kind==='start').at;
  const stop=early.timeline.find(e=>e.inning===i.inning&&e.kind==='stop').at;
  const close=early.timeline.find(e=>e.inning===i.inning&&e.kind==='close').at;
  const settle=early.timeline.find(e=>e.inning===i.inning&&e.kind==='settlement').at;
  const relative=runInning({seed:42,runner:i.runner,inning:i.inning,encounter:'verified'});
  assert.equal(i.terminal,start+relative.L);
  assert.equal(stop,start+relative.events.at(-1).at);
  assert.ok(stop<close&&close<settle);
  assert.deepEqual(early.ledger.settlements.find(x=>x.inning===i.inning).payload.result.terminal,i.terminal);
}
assert.equal(early.now,34);
console.log('Three-team cycle, allocation, notice and early-capture clock checks passed');
