import assert from 'node:assert/strict';
import { CONTRACT_VERSION, canonical, validateScenario, validateEnvelope, inspectReceipts } from './contract.mjs';

const scope = { matchId: 'm1', inningId: 'i1', teamIds: ['A','B'], systemIds: ['S'] };
const scenario = { contractVersion: CONTRACT_VERSION, scenarioId: 's1', dataVersion: 'd1',
  ruleVersion: 'D001-D036', experimentConfigId: 'x1', timetableId: 't1', seed: 42,
  timeUnit: 'second', movementCost: 'none', mode: 'synthetic' };
const event = (patch = {}) => ({ contractVersion: CONTRACT_VERSION, type: 'event', id: 'e1',
  matchId: 'm1', inningId: 'i1', ownerId: 'A', kind: 'capture-report',
  occurredAt: 4, receivedAt: 5, receiptSequence: 1, payload: { station: 'synthetic-a' }, ...patch });

assert.equal(validateScenario(scenario), true);
assert.equal(validateScenario({ ...scenario, movementCost: 'points' }), false);
assert.equal(validateScenario({ ...scenario, mode: 'live' }), false);
assert.equal(validateScenario({ ...scenario, seed: 0.5 }), false);
assert.equal(canonical({ b: 1, a: { y: 2, x: 3 } }), canonical({ a: { x: 3, y: 2 }, b: 1 }));
assert.equal(validateEnvelope(event(), scope), 'well-formed');
assert.equal(validateEnvelope(event({ receivedAt: 3 }), scope), 'malformed');
assert.equal(validateEnvelope(event({ occurredAt: 4.5 }), scope), 'malformed');
assert.equal(validateEnvelope(event({ inningId: 'old' }), scope), 'wrong-scope');
assert.equal(validateEnvelope(event({ matchId: 'other' }), scope), 'wrong-scope');
assert.equal(validateEnvelope(event({ ownerId: 'unknown' }), scope), 'unknown-owner');
assert.equal(validateEnvelope(event({ type: 'action', ownerId: 'S' }), scope), 'unknown-owner');
assert.equal(validateEnvelope(event({ payload: { value: Infinity } }), scope), 'malformed');
assert.equal(validateEnvelope(event({ payload: { value: undefined } }), scope), 'malformed');
assert.throws(() => validateEnvelope(event(), { ...scope, systemIds: ['A'] }), TypeError);

const statuses = records => inspectReceipts(records, scope).map(row => row.status);
const repeat = event({ receivedAt: 6, receiptSequence: 2 });
assert.deepEqual(statuses([event(), repeat]), ['candidate','repeat']);
assert.deepEqual(statuses([repeat, event()]), ['repeat','candidate']);
assert.deepEqual(statuses([event(), event({ ownerId: 'B', receiptSequence: 2 })]), ['identity-conflict','identity-conflict']);
assert.deepEqual(statuses([event(), event({ payload: { station: 'synthetic-b' }, receiptSequence: 2 })]), ['identity-conflict','identity-conflict']);
assert.deepEqual(statuses([event(), event({ id: 'e2' })]), ['sequence-conflict','sequence-conflict']);
assert.deepEqual(statuses([event({ receivedAt: 6 }), event({ id: 'e2', receiptSequence: 2 })]), ['candidate','order-conflict']);
assert.deepEqual(statuses([event(), event({ id: 'e2', receiptSequence: 2 })]), ['candidate','candidate']);
assert.deepEqual(statuses([event(), event({ inningId: 'old' })]), ['candidate','wrong-scope']);
const records = [event(), repeat, event({ id: 'e2', receiptSequence: 3, receivedAt: 7 })];
const before = canonical(records);
assert.deepEqual(inspectReceipts(records, scope), inspectReceipts(records, scope));
assert.equal(canonical(records), before);
// Review P1: receipt-order validation must precede duplicate classification.
assert.deepEqual(statuses([event({ receivedAt: 10 }), event({ receivedAt: 5, receiptSequence: 2 })]),
  ['candidate','order-conflict']);
assert.deepEqual(statuses([event(), event({ id: 'e2', receivedAt: 10, receiptSequence: 2 }),
  event({ receivedAt: 6, receiptSequence: 3 })]), ['candidate','candidate','order-conflict']);
assert.deepEqual(statuses([event({ receivedAt: 10, receiptSequence: 2 }),
  event({ receivedAt: 5, receiptSequence: 3 }), event({ id: 'e2', receivedAt: 11, receiptSequence: 1 })]),
  ['order-conflict','order-conflict','candidate']);
assert.deepEqual(statuses([event({ receivedAt: 5, receiptSequence: 2 }), event({ receivedAt: 10 }),
  event({ receivedAt: 11, receiptSequence: 3 })]), ['order-conflict','candidate','repeat']);
assert.deepEqual(statuses([event(), event({ id: 'e2', receivedAt: 10, receiptSequence: 2 }),
  event({ receivedAt: 6, receiptSequence: 3 }), event({ receivedAt: 11, receiptSequence: 4 })]),
  ['candidate','candidate','order-conflict','repeat']);
// Conflict precedence is retained even if receipt times also conflict.
assert.deepEqual(statuses([event({ receivedAt: 10 }), event({ ownerId: 'B', receiptSequence: 2 })]),
  ['identity-conflict','identity-conflict']);
assert.deepEqual(statuses([event(), event({ receiptSequence: 2 }), event({ id: 'e2', receiptSequence: 2 })]),
  ['sequence-conflict','sequence-conflict','sequence-conflict']);
// Review P2: scope validation also applies to empty batches.
assert.deepEqual(inspectReceipts([], scope), []);
assert.throws(() => inspectReceipts([], null), TypeError);
assert.throws(() => inspectReceipts([], { ...scope, systemIds: ['A'] }), TypeError);
assert.throws(() => inspectReceipts([], { ...scope, teamIds: Array(1) }), TypeError);
console.log('36 input-contract assertions passed');
