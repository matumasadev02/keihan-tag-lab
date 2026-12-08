// Synthetic O03 comparison. Only the classified main outcome is a trusted input.
import assert from 'node:assert/strict';

const slots = [4, 8, 12, 16];
const deadline = 4;
const retention = 4;
const teams = ['A', 'B', 'C'];
const originalHunters = ['B', 'C'];
const laterHunters = ['A', 'B'];
const policies = ['current-roles-control', 'end-at-inning', 'original-result-only'];

function notifications({ policy, input }) {
  const { endedAt, endCause = 'normal', nextStart, resolvedAt, status, responsibility } = input;
  function recipientsAt(t) {
    if (t < endedAt) return originalHunters;
    if (endCause === 'safety') return [];
    if (policy === 'current-roles-control' && nextStart !== null && t >= nextStart) return laterHunters;
    if (policy === 'original-result-only' && t <= endedAt + retention) return originalHunters;
    return [];
  }

  const t = resolvedAt === null
    ? undefined
    : slots.find(slot => slot >= deadline && slot >= resolvedAt && recipientsAt(slot).length > 0);
  const pending = slots.filter(slot => slot >= deadline && slot < endedAt && (resolvedAt === null || slot < resolvedAt));
  const safety = endCause === 'safety' ? { tick: endedAt, recipients: teams, notice: 'safety-stop' } : null;
  if (t === undefined) return { pending, result: null, safety };
  const allowEffect = t < endedAt || policy === 'current-roles-control';
  const effect = allowEffect && status === 'failed' && responsibility === 'player' ? 'synthetic-approved-attribute' : null;
  return { pending, result: { tick: t, inning: 'i1', recipients: recipientsAt(t), status, effect }, safety };
}

const knownFailure = { status: 'failed', responsibility: 'player' };
const oldLive = { tick: 4, inning: 'i1', recipients: ['B', 'C'], status: 'failed', effect: 'synthetic-approved-attribute' };
const oldLate = { tick: 8, inning: 'i1', recipients: ['B', 'C'], status: 'failed', effect: null };
const lateControl = { tick: 8, inning: 'i1', recipients: ['A', 'B'], status: 'failed', effect: 'synthetic-approved-attribute' };
const safetyNotice = { tick: 7, recipients: ['A', 'B', 'C'], notice: 'safety-stop' };

const scenarios = [
  { id: 'normal-live-failure', input: { ...knownFailure, resolvedAt: 4, endedAt: 7, nextStart: 8 },
    pending: [], expected: [oldLive, oldLive, oldLive] },
  { id: 'normal-live-undetermined', input: { ...knownFailure, responsibility: 'undetermined', resolvedAt: 4, endedAt: 7, nextStart: 8 },
    pending: [], expected: policies.map(() => ({ ...oldLive, effect: null })) },
  { id: 'early-achieved-a', input: { ...knownFailure, status: 'achieved', resolvedAt: 1, endedAt: 7, nextStart: 8 },
    pending: [], expected: policies.map(() => ({ ...oldLive, status: 'achieved', effect: null })) },
  { id: 'early-achieved-b', input: { ...knownFailure, status: 'achieved', resolvedAt: 3, endedAt: 7, nextStart: 8 },
    pending: [], expected: policies.map(() => ({ ...oldLive, status: 'achieved', effect: null })) },
  { id: 'roles-change', input: { ...knownFailure, resolvedAt: 7, endedAt: 7, nextStart: 8 },
    pending: [4], expected: [lateControl, null, oldLate] },
  { id: 'publication-at-close', input: { ...knownFailure, resolvedAt: 7, endedAt: 8, nextStart: 10 },
    pending: [4], expected: [{ ...lateControl, tick: 12 }, null, oldLate] },
  { id: 'last-retained-tick', input: { ...knownFailure, resolvedAt: 10, endedAt: 8, nextStart: 10 },
    pending: [4], expected: [{ ...lateControl, tick: 12 }, null, { ...oldLate, tick: 12 }] },
  { id: 'after-retention', input: { ...knownFailure, resolvedAt: 10, endedAt: 7, nextStart: 8 },
    pending: [4], expected: [{ ...lateControl, tick: 12 }, null, null] },
  { id: 'no-next-inning', input: { ...knownFailure, resolvedAt: 7, endedAt: 7, nextStart: null },
    pending: [4], expected: [null, null, oldLate] },
  { id: 'no-final-result', input: { ...knownFailure, resolvedAt: null, endedAt: 9, nextStart: 10 },
    pending: [4, 8], expected: [null, null, null] },
  { id: 'capture-before-main-deadline', input: {
    status: 'expired', responsibility: 'undetermined', resolvedAt: 3, endedAt: 3, nextStart: 5,
  }, pending: [], expected: [
    { ...lateControl, status: 'expired', effect: null }, null, { ...oldLate, tick: 4, status: 'expired' },
  ] },
  { id: 'safety-while-result-unresolved', input: {
    ...knownFailure, resolvedAt: null, endedAt: 7, endCause: 'safety', nextStart: null,
  }, pending: [4], expected: [null, null, null], safety: safetyNotice },
  { id: 'safety-on-non-publication-tick', input: {
    ...knownFailure, status: 'interrupted', resolvedAt: 7, endedAt: 7, endCause: 'safety', nextStart: null,
  }, pending: [4], expected: [null, null, null], safety: safetyNotice },
];

const rows = scenarios.flatMap(({ id, input, pending, expected, safety = null }) => policies.map((policy, index) => {
  const expectedFrame = { pending, result: expected[index], safety };
  const observed = notifications({ policy, input: { ...input, hiddenSub: 'accepted', balance: 5 } });
  const alternative = notifications({ policy, input: { ...input, hiddenSub: null, balance: 0 } });
  assert.deepStrictEqual(observed, expectedFrame, `${id} / ${policy}`);
  assert.deepStrictEqual(alternative, expectedFrame, `${id} / ${policy}: private inputs`);
  return { id, policy, input, expected: expectedFrame, observed };
}));

const summaries = policies.map(policy => {
  const late = rows.filter(row => row.policy === policy && row.observed.result?.tick >= row.input.endedAt);
  return {
    policy, lateResults: late.length,
    lateResultsSentOutsideOriginalHunters: late.filter(row =>
      row.observed.result.recipients.some(team => !originalHunters.includes(team))).length,
    lateEffects: late.filter(row => row.observed.result.effect !== null).length,
  };
});
console.log(JSON.stringify({ settings: { slots, deadline, retention }, summaries, rows }, null, 2));
