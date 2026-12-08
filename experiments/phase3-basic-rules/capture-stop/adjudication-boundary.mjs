// C03 synthetic traces with an upstream-supplied D020 stop.
import assert from 'node:assert/strict';
import { emptyLedger, settleWithBC } from '../../../engine/adjudication/adjudicate.mjs';

const base = {
  inning: 'i1', s: 0, T: 40, W: 3, V: 2, now: 13, closedThrough: 11, hard: 100,
  stop: { kind: 'capture', tick: 8 }, runner: 'R', hunters: ['H1', 'H2'], systemActors: ['S'],
  mainPlan: [{ id: 'main', start: 0, deadline: 30 }],
};

function report(seq, actor, t, extra = {}) {
  return {
    gate: true, inning: base.inning, id: `report-${seq}`, seq, tick: t, receipt: t,
    verdict: 'verified', resolvedAt: t, kind: 'capture', target: null, actor, ...extra,
  };
}

const original = report(1, 'H1', 8);
const rejected = { ...original, verdict: 'invalid', resolvedAt: 10 };
const later = [report(2, 'H1', 9), report(3, 'H1', 10), report(4, 'H2', 12)];

function exception(cause) {
  return { kind: 'review-required', cause, terminal: 8, captureTeams: [], ledgerSize: 0, newEffects: 0 };
}

function capture(terminal, captureTeams) {
  return { kind: 'settled', cause: 'capture', terminal, captureTeams, ledgerSize: 1, newEffects: 1 };
}

const cases = [
  { id: 'receive-window-open', config: { now: 9, closedThrough: 9 }, raw: [original],
    expected: { kind: 'pending', cause: null, terminal: null, captureTeams: [], ledgerSize: 0, newEffects: 0 } },
  { id: 'unresolved-original', raw: [{ ...original, verdict: 'pending' }, ...later],
    expected: exception('unresolved-evidence') },
  { id: 'invalid-original', raw: [rejected], expected: exception('invalid-freeze') },
  { id: 'invalid-original-new-ids-after-stop', config: { now: 45, closedThrough: 43 }, raw: [rejected, ...later],
    expected: exception('invalid-freeze') },
  { id: 'verified-at-verification-deadline', raw: [{ ...original, receipt: 10, resolvedAt: 13 }, ...later.slice(2)],
    expected: capture(8, ['H1']) },
  { id: 'verified-after-verification-deadline', config: { now: 14 }, raw: [{ ...original, receipt: 10, resolvedAt: 14 }],
    expected: exception('unresolved-evidence') },
  { id: 'simultaneous-verified-at-stop', raw: [original, report(2, 'H2', 8), ...later.slice(1)],
    expected: capture(8, ['H1', 'H2']) },
  { id: 'same-id-retry-at-stop', retrySeq: 2, raw: [original, { ...original, seq: 2, receipt: 9, resolvedAt: 9 }],
    expected: capture(8, ['H1']) },
  { id: 'safety-at-same-time-as-capture', config: { stop: { kind: 'safety', tick: 8 } }, raw: [original, ...later],
    expected: exception('safety') },
  { id: 'outside-competition-with-stop-removed-control', config: { stop: null, now: 45, closedThrough: 43 },
    raw: [rejected, ...later], expected: capture(9, ['H1']) },
];

const rows = cases.map(({ id, config, raw, expected, retrySeq }) => {
  const input = { match: id, revision: 'r1', config: { ...base, ...config }, raw, ledger: emptyLedger() };
  const decision = settleWithBC(input);
  const observed = {
    kind: decision.kind, cause: decision.result?.reason ?? decision.adjudication?.cause ?? null,
    terminal: decision.result?.terminal ?? decision.adjudication?.terminal ?? null,
    captureTeams: decision.result?.captureTeams ?? decision.adjudication?.captureTeams ?? [],
    ledgerSize: decision.ledger.settlements.length, newEffects: decision.emitted.length,
  };
  assert.deepStrictEqual(observed, expected, id);
  if (retrySeq !== undefined) {
    const retryAudit = decision.adjudication.audit.find(row => row.seq === retrySeq);
    assert.deepStrictEqual(retryAudit, { actor: 'H1', id: 'report-1', seq: retrySeq, why: 'retry' });
  }
  return { id, input, expected, observed };
});
console.log(JSON.stringify({ settings: 'synthetic-c03-v1', rows }, null, 2));
