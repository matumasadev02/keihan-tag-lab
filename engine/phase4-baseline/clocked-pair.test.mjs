import assert from 'node:assert/strict';
import {policyInput} from './contract.mjs';
import {runClockedPair,saveNormal} from './clocked-pair.mjs';
import {emptyLedger,correct} from '../adjudication/adjudicate.mjs';

const n=tick=>({tick,publicPhase:'running',main:{id:'m1',kind:'example',condition:'synthetic',deadline:4},
  safetyNotice:null,status:'failed',attributes:['station-zone']});
const view={teamId:'H',role:'hunter',at:9,ownPosition:{mode:'station',stationId:'a',readyAt:0},
  publishedLocations:[],actionHints:[]};
const notices=[n(8),n(4)];
assert.deepEqual(policyInput({...view,mainNotices:notices}),policyInput({...view,mainNotices:notices.toReversed()}));
assert.deepEqual(policyInput({...view,mainNotices:notices}).mainNotices.map(x=>x.tick),[4,8]);
assert.deepEqual(notices.map(x=>x.tick),[8,4]);
const cap=runClockedPair({seed:42,encounter:'denied',deadline:40});
assert.equal(cap.kind,'normal');
assert.equal(cap.winner,'tie');
assert.equal(cap.now,34);
assert.equal(cap.ledger.settlements.length,2);
assert.deepEqual(cap.innings.map(i=>i.terminal),[14,31]);
assert.deepEqual(cap.timeline.filter(x=>x.kind==='start').map(x=>x.at),[2,19]);
assert.ok(cap.timeline.every((e,i,a)=>!i||e.at>=a[i-1].at));
assert.deepEqual(runClockedPair({seed:42,encounter:'denied',deadline:40}),cap);
const blocked=runClockedPair({seed:42,deadline:33});
assert.equal(blocked.reason,'insufficient-pair-reserve');
assert.equal(blocked.ledger.settlements.length,0);
const missing=runClockedPair({seed:42,encounter:'denied',readiness:[true,false]});
assert.equal(missing.kind,'blocked');
assert.equal(missing.winner,null);
assert.equal(missing.ledger.settlements.length,1);
// Disable captures in this fixture so the scheduled local safety stop is reached.
const safety=runClockedPair({seed:42,encounter:'denied',safetyAt:4});
assert.equal(safety.kind,'review-required');
assert.equal(safety.winner,null);
assert.equal(safety.ledger.settlements.length,0);
assert.equal(safety.timeline.filter(e=>e.kind==='start').length,1);

const scope={matchId:'m',inningId:'i',teamIds:['A','B'],systemIds:['S']};
const config={inning:'i',runner:'A',hunters:['B'],systemActors:['S'],s:2,T:12,W:2,V:1,
  hard:40,now:17,closedThrough:16,mainPlan:[]};
const args={scope,config,records:[]};
const once=saveNormal({...args,ledger:emptyLedger()});
assert.equal(once.kind,'settled');
const again=saveNormal({...args,ledger:once.ledger});
assert.equal(again.duplicate,true);
assert.deepEqual(again.ledger,once.ledger);
assert.deepEqual(again.emitted,[]);
const pending=saveNormal({...args,config:{...config,now:13,closedThrough:13},ledger:emptyLedger()});
assert.equal(pending.kind,'pending');
assert.equal(pending.ledger.settlements.length,0);
const corrected=correct(once.ledger,{match:'m',inning:'i',revision:'r2',supersedes:'r1',
  reason:'synthetic review',evidenceRef:'fixture',proposedResult:{...once.result,L:5}});
assert.deepEqual(corrected.settlements,once.ledger.settlements);
assert.deepEqual(corrected.appliedEffects,once.ledger.appliedEffects);
assert.equal(corrected.corrections[0].status,'review-required');
console.log('Step 2 clock/ledger and notice normalization checks passed');
