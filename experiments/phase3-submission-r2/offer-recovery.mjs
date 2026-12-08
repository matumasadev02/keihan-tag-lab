// Synthetic offline comparison of D022 waiting and two non-player recovery options.
import assert from 'node:assert/strict';
import * as adjudication from '../../engine/adjudication/adjudicate.mjs';
import { inspect } from './offer-history.mjs';

const { correct, emptyLedger, settleWithBC } = adjudication;
const match = 'match-s03';
const revision = 'r1';
const wait = 10;
const config = {
  inning: 'i1', s: 0, T: 40, W: 3, V: 2, now: 45, closedThrough: 43, hard: 200,
  stop: null, runner: 'R', hunters: ['H'], systemActors: ['S'], mainPlan: [],
};

function event(seq, t, kind, target, actor = 'R', extra = {}) {
  return {
    gate: true, inning: config.inning, id: `event-${seq}`, seq, tick: t, receipt: t, verdict: 'verified',
    resolvedAt: t, kind, target, actor, ...extra,
  };
}

const request = (seq, t, gen, deadline) => event(seq, t, 'request', gen, 'R', { deadline });
const offer = (seq, t, gen, deadline) => event(seq, t, 'offer', gen, 'S', { deadline, challengeLength: 25 });

function run(raw, inning = config, ledger = emptyLedger()) {
  return settleWithBC({ match, revision, config: inning, raw, ledger });
}

function replayWaiting(raw, settlement, inning = config) {
  const inspection = inspect(adjudication, inning, raw, settlement);
  if (inspection.kind !== 'offline-verified') return { kind: inspection.kind };

  let slotReleasedAt = inning.s;
  let waitRetainedUntil = inning.s;
  let waitRestoredUntil = inning.s;
  const offerTicks = new Map(inspection.offers.map(({ gen, t }) => [gen, t]));
  for (const sub of settlement.result.sub) {
    const { status, t, attribution } = sub.result;
    slotReleasedAt = Math.max(slotReleasedAt, t);
    if (!offerTicks.has(sub.id)) continue;
    const until = offerTicks.get(sub.id) + wait;
    waitRetainedUntil = Math.max(waitRetainedUntil, until);
    const exempt = attribution === 'non-player' && ['invalid', 'interrupted'].includes(status);
    if (!exempt) waitRestoredUntil = Math.max(waitRestoredUntil, until);
  }
  return {
    kind: 'offline-verified', offers: inspection.offers.map(({ gen, t }) => [gen, t]), slotReleasedAt,
    retainFrom: Math.max(slotReleasedAt, waitRetainedUntil),
    restoreFrom: Math.max(slotReleasedAt, waitRestoredUntil),
  };
}

const checks = [];
const rows = [];
function check(label, actual, expected) {
  assert.deepStrictEqual(actual, expected, label);
  checks.push(label);
}

function verify(label, raw, expected, inning = config, prior = emptyLedger()) {
  const result = run(raw, inning, prior);
  const observed = replayWaiting(raw, result, inning);
  check(label, observed, expected);
  rows.push({
    label, input: { match, revision, config: inning, raw, ledger: prior },
    settlementKind: result.kind, endRecords: result.emitted, expected, observed,
  });
  return result;
}

function offline(offers, slotReleasedAt, retainFrom, restoreFrom) {
  return { kind: 'offline-verified', offers, slotReleasedAt, retainFrom, restoreFrom };
}

const acceptedTrace = t => [
  request(1, 1, 'g', 10), offer(2, t, 'g', 8), event(3, 5, 'accept', 'g'), event(4, 8, 'abandon', 'g'),
];
const early = verify('early-offer', acceptedTrace(2), offline([['g', 2]], 8, 12, 12));
const late = verify('later-offer', acceptedTrace(4), offline([['g', 4]], 8, 14, 14));
check('same-settlement-different-offer-tick', early.ledger, late.ledger);
check('same-end-effects-different-offer-tick', early.emitted, late.emitted);

verify('generation-failure', [request(1, 1, 'g', 10), event(2, 3, 'generation-failed', 'g', 'S')],
  offline([], 3, 3, 3));

const twoOffers = [
  request(1, 1, 'first', 10), offer(2, 2, 'first', 8), event(3, 3, 'reject', 'first'),
  request(4, 12, 'second', 18), offer(5, 13, 'second', 18), event(6, 14, 'accept', 'second'),
];
const evidence = attribution => [...twoOffers, event(7, 15, 'sub-interrupt', 'second', 'S', { cause: 'outage', attribution })];
verify('confirmed-non-player', evidence('non-player'), offline([['first', 2], ['second', 13]], 15, 23, 15));
verify('unknown-responsibility', evidence('undetermined'), offline([['first', 2], ['second', 13]], 15, 23, 23));
verify('player-responsibility', evidence('player'), offline([['first', 2], ['second', 13]], 15, 23, 23));

const earlyRaw = acceptedTrace(2);
verify('whole-inning-still-pending', earlyRaw, { kind: 'blocked' }, { ...config, now: 10, closedThrough: 10 });
check('pending-result', rows.at(-1).settlementKind, 'pending');

verify('safety-stop', earlyRaw, { kind: 'blocked' }, { ...config, stop: { kind: 'safety', tick: 7 } });
check('safety-review', rows.at(-1).settlementKind, 'review-required');
check('safety-no-end-effects', rows.at(-1).endRecords, []);

const retry = verify('same-final-input-retried', earlyRaw, offline([['g', 2]], 8, 12, 12), config, early.ledger);
check('retry-no-end-effects', { duplicate: retry.duplicate, emitted: retry.emitted }, { duplicate: true, emitted: [] });

const correctionInput = {
  match, inning: config.inning, revision: 'r2', supersedes: revision, reason: 'review',
  evidenceRef: 'synthetic', proposedResult: { ...early.result, sub: [] },
};
const beforeCorrection = structuredClone(early.ledger);
const ledgerWithCorrection = correct(early.ledger, correctionInput);
check('pending-correction-audit-only',
  { input: early.ledger, returned: ledgerWithCorrection },
  {
    input: beforeCorrection,
    returned: {
      ...beforeCorrection,
      corrections: [{
        ...correctionInput, key: JSON.stringify([match, config.inning]), status: 'review-required',
      }],
    },
  });
check('pending-correction-not-a-wait-override',
  replayWaiting(earlyRaw, { ...early, ledger: ledgerWithCorrection }), { kind: 'blocked' });

const nextInning = { ...config, inning: 'i2', s: 50, now: 95, closedThrough: 93 };
verify('next-inning-fresh-wait', [], offline([], 50, 50, 50), nextInning, ledgerWithCorrection);

console.log(JSON.stringify({ settings: { wait }, checks, rows, correctionInput }, null, 2));
