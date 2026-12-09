import assert from 'node:assert/strict';
import { CONTRACT_VERSION } from '../input-contract/contract.mjs';
import { prepareStopInput, replayPrepared } from './bridge.mjs';

const scope = { matchId:'m', inningId:'i', teamIds:['R','H1','H2'], systemIds:['S'] };
const config = { inning:'i', runner:'R', hunters:['H1','H2'], systemActors:['S'],
  s:0,T:20,W:3,V:2,hard:40,now:25,closedThrough:23,mainPlan:[] };
const report = (patch = {}) => ({ contractVersion:CONTRACT_VERSION, type:'event', id:'c1',
  matchId:'m', inningId:'i', ownerId:'H1', kind:'capture-report',
  occurredAt:7, receivedAt:8, receiptSequence:1, payload:{classification:'eligible'}, ...patch });
const run = (records, safety = null) => replayPrepared(scope, config, records, safety);
const p = run([report()]);
assert.deepEqual(p.stop,{kind:'capture',tick:8});
assert.equal(p.adjudication.terminal,7);
assert.deepEqual(p.adjudication.captureTeams,['H1']);
assert.equal(run([report(),report({receivedAt:9,receiptSequence:2})]).raw.length,1);
assert.deepEqual(run([report()],8).stop,{kind:'safety',tick:8});
assert.equal(run([report()],8).adjudication.kind,'exception');
assert.deepEqual(run([report()],8).raw,[]);
assert.equal(run([report({payload:{classification:'hold'}})]).kind,'review-required');
assert.equal(run([report({payload:{classification:'invalid'}})]).stop,null);
assert.equal(run([report({receivedAt:20})]).reason,'timing-outside-bridge');
assert.equal(run([report(),report({id:'c2'})]).reason,'receipt-conflict-or-future');
assert.deepEqual(run([report(),report({id:'c2'})],8).localSafety,{kind:'safety',tick:8});
assert.equal(run([report({inningId:'old'})]).kind,'review-required');
assert.equal(run([report({receivedAt:26})]).kind,'review-required');
assert.deepEqual(run([report()]),run([report()]));
assert.throws(()=>prepareStopInput(scope,{...config,inning:'other'},[]));
console.log('16 stop-input assertions passed');
