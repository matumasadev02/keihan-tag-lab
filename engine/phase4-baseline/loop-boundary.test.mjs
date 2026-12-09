import assert from 'node:assert/strict';
import {runInning} from './vertical-slice.mjs';

const base={seed:42,runner:'A',inning:'i1',encounter:'denied'};
const control=runInning(base);
const invalid=runInning({...base,invalidProbeTeam:'A'});
assert.equal(invalid.rejected.length,1);
assert.equal(invalid.rejected[0].accepted,false);
assert.deepEqual(invalid.rejected[0].before,invalid.rejected[0].after);
assert.deepEqual({...invalid,rejected:[]},control);

const alternate=runInning({...base,hunterStart:'d'});
const runnerTrace=r=>r.decisionTrace.filter(x=>x.team==='A');
assert.notDeepEqual(alternate.decisionTrace.find(x=>x.team==='B').input.ownPosition,
  control.decisionTrace.find(x=>x.team==='B').input.ownPosition);
assert.deepEqual(runnerTrace(alternate),runnerTrace(control));

const trusted={inning:'i1',verified:true};
const continuity=(through,receipt=through)=>({...trusted,kind:'continuity',through,receipt});
const result={...trusted,kind:'result',target:'m1',receipt:4,status:'failed',responsibility:'player',
  attributes:['station-zone','private-location']};
const records=[continuity(4),continuity(8),result];
const notified=runInning({...base,noticeRecords:records});
assert.deepEqual(notified.notices.map(n=>[n.tick,n.status,n.attributes]),[
  [4,'failed',['station-zone']],[8,'failed',['station-zone']]]);
assert.ok(notified.decisionTrace.some(x=>x.team==='B'&&x.input.mainNotices.length>0));
assert.ok(notified.decisionTrace.every(x=>x.team==='B'||x.input.mainNotices.length===0));
assert.ok(notified.decisionTrace.every(x=>x.input.mainNotices.every(n=>n.tick<=x.at)));
const privateChanged=runInning({...base,noticeRecords:[...records,
  {...trusted,kind:'private-sub',receipt:5,balance:123,secretLocation:'d'}]});
assert.deepEqual(privateChanged.notices,notified.notices);
assert.deepEqual(privateChanged.decisionTrace,notified.decisionTrace);
assert.deepEqual(runInning({...base,hunterStart:'d',noticeRecords:records}).decisionTrace.filter(x=>x.team==='A'),
  runnerTrace(notified));

const delayed=runInning({...base,noticeRecords:[continuity(4,5),continuity(8),result]});
assert.deepEqual(delayed.notices.map(n=>n.tick),[8]);
const pending=runInning({...base,noticeRecords:[continuity(4),continuity(8),{...result,receipt:6}]});
assert.deepEqual(pending.notices.map(n=>[n.tick,n.status,n.attributes]),[
  [4,'pending',[]],[8,'failed',['station-zone']]]);
const untrusted=runInning({...base,noticeRecords:[continuity(4),{...result,inning:'old'}]});
assert.deepEqual(untrusted.notices.map(n=>n.status),['pending']);
const stopped=runInning({...base,noticeRecords:records,safetyAt:8});
assert.deepEqual(stopped.notices.map(n=>n.tick),[4]);
assert.equal(stopped.score,null);
console.log('Loop boundary checks passed: invalid request, private-state comparison and notification prefix cases');
