import assert from 'node:assert/strict';
import {runInning} from './vertical-slice.mjs';

const base={seed:42,runner:'A',inning:'i1',teamCount:3,encounter:'denied'};
const trusted={inning:'i1',verified:true};
const continuity=(through,receipt=through)=>({...trusted,kind:'continuity',through,receipt});
const failed={...trusted,kind:'result',target:'m1',receipt:6,status:'failed',responsibility:'player',
  attributes:['station-zone','private-location','sub-state']};
const rows=[continuity(4),continuity(8),failed];
const history=(run,team)=>{
  const seen=new Map();
  for(const e of run.decisionTrace.filter(e=>e.team===team))for(const n of e.input.mainNotices)seen.set(n.tick,n);
  return [...seen.values()];
};
const at=(run,team,tick)=>run.decisionTrace.find(e=>e.team===team&&e.at===tick);
const baseline=runInning({...base,noticeRecords:rows});

// These exact four decisions are the 3-team loop's published decision points.
for(const team of ['B','C']) {
  const decisions=baseline.decisionTrace.filter(e=>e.team===team);
  assert.deepEqual(decisions.map(e=>e.at).slice(-4),[4,6,8,10]);
  assert.equal(decisions[0].at,0);
  assert.ok([2,3].includes(decisions[1].at));
  assert.ok(decisions.some(e=>e.at===4&&e.input.mainNotices.length===1));
  assert.ok(decisions.some(e=>e.at===8&&e.input.mainNotices.length===2));
  assert.ok(decisions.every(e=>e.input.mainNotices.every(n=>n.tick<=e.at)));
  assert.ok(decisions.every(e=>e.input.mainNotices.every(n=>n.status==='pending'||n.status==='failed')));
  for(const tick of [4,6,8,10]) {
    const decision=decisions.find(e=>e.at===tick);
    const expected=baseline.notices.filter(n=>n.tick<=tick).map(({recipients,...notice})=>notice);
    assert.deepEqual(decision.input.mainNotices,expected);
  }
}
assert.deepEqual(baseline.notices.map(n=>[n.tick,n.status,n.attributes,n.recipients]),[
  [4,'pending',[],['B','C']],[8,'failed',['station-zone'],['B','C']]
]);
assert.deepEqual(history(baseline,'B'),history(baseline,'C'));
assert.ok(baseline.decisionTrace.filter(e=>e.team==='A').every(e=>e.input.mainNotices.length===0));

// Reordering and exact duplicate verified rows cannot change published outputs or either hunter's notice history.
const permuted=runInning({...base,noticeRecords:[failed,continuity(8),continuity(4),continuity(4)]});
assert.deepEqual(permuted.notices,baseline.notices);
for(const h of ['B','C'])assert.deepEqual(history(permuted,h),history(baseline,h));

// An unapproved/private attribute and private sub record are not projected to either hunter.
const privateRows=runInning({...base,secondHunterStart:'c',noticeRecords:[...rows,failed,
  {...trusted,kind:'private-sub',receipt:5,balance:123,secretLocation:'d'}]});
assert.deepEqual(privateRows.notices,baseline.notices);
for(const h of ['B','C'])assert.deepEqual(history(privateRows,h),history(baseline,h));
assert.deepEqual(privateRows.decisionTrace.filter(e=>e.team==='B'),baseline.decisionTrace.filter(e=>e.team==='B'));
assert.notDeepEqual(privateRows.decisionTrace.find(e=>e.team==='C').input.ownPosition,
  baseline.decisionTrace.find(e=>e.team==='C').input.ownPosition);
assert.ok(baseline.notices.every(n=>!n.attributes.includes('private-location')&&!n.attributes.includes('sub-state')));

// A result received after tick 4 cannot change that earlier prefix; the later tick sees it.
const withoutResult=runInning({...base,noticeRecords:[continuity(4),continuity(8)]});
assert.deepEqual(at(withoutResult,'B',4).input.mainNotices,at(baseline,'B',4).input.mainNotices);
assert.deepEqual(at(withoutResult,'C',4).input.mainNotices,at(baseline,'C',4).input.mainNotices);
assert.equal(at(withoutResult,'B',8).input.mainNotices[1].status,'pending');
assert.equal(at(baseline,'B',8).input.mainNotices[1].status,'failed');

// Missing tick-4 continuity suppresses that slot even when the result is already received;
// tick-8 continuity permits the failed result to appear then.
const lateContinuity=runInning({...base,noticeRecords:[continuity(4,5),continuity(8),{...failed,receipt:4}]});
assert.deepEqual(lateContinuity.notices.map(n=>n.tick),[8]);
assert.deepEqual(history(lateContinuity,'B'),history(lateContinuity,'C'));
console.log('3-team notification prefix checks passed: shared histories, duplicate/permuted evidence, privacy, and receipt boundaries');
