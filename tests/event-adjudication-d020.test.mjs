import test from 'node:test';
import assert from 'node:assert/strict';
import {
  adjudicateInning,
  canReservePair,
  comparePairs,
  correct,
  emptyLedger,
  normalizeLog,
  publicFrame,
  remaining,
  settleWithBC,
} from '../engine/adjudication/adjudicate.mjs';

const baseConfig = (overrides = {}) => ({
  inning: 'i1',
  s: 0,
  T: 100,
  W: 10,
  V: 5,
  now: 115,
  closedThrough: 110,
  hard: 200,
  stop: null,
  runner: 'R',
  hunters: ['H1'],
  systemActors: ['S'],
  mainPlan: [
    { id: 'm1', start: 0, deadline: 40 },
    { id: 'm2', start: 40, deadline: 80 },
  ],
  ...overrides,
});

const ev = (seq, t, kind, target, actor = 'R', extra = {}) => ({
  gate: true,
  inning: 'i1',
  id: `e${seq}`,
  seq,
  tick: t,
  receipt: t,
  verdict: 'verified',
  resolvedAt: t,
  kind,
  target,
  actor,
  ...extra,
});

function permutations(arr) {
  if (arr.length <= 1) return [arr];
  const out = [];
  for (let i = 0; i < arr.length; i++) {
    const rest = [...arr.slice(0, i), ...arr.slice(i + 1)];
    for (const p of permutations(rest)) out.push([arr[i], ...p]);
  }
  return out;
}

test('1. D020/A03 unified main issue-tick rule: issue tick ineligible, next tick valid, same-tick handoff', () => {
  const cfg = baseConfig();
  // Claim on m1.start (0) is ineligible in both E2 and E3 views -> m1 fails at natural deadline 40.
  const issueTickRes = adjudicateInning(cfg, [ev(1, 0, 'main-achieve', 'm1')]);
  assert.equal(issueTickRes.kind, 'normal');
  assert.equal(issueTickRes.main[0].result.status, 'failed');
  assert.equal(issueTickRes.main[0].result.t, 40);

  // Claim on m1.start + 1 (1) and m2.start (40) -> m1 achieved at 1, m2 fails at 80 (claim at 40 ignored).
  const nextTickRes = adjudicateInning(cfg, [
    ev(1, 1, 'main-achieve', 'm1'),
    ev(2, 40, 'main-achieve', 'm2'),
  ]);
  assert.equal(nextTickRes.kind, 'normal');
  assert.equal(nextTickRes.main[0].result.status, 'achieved');
  assert.equal(nextTickRes.main[0].result.t, 1);
  assert.equal(nextTickRes.main[1].result.status, 'failed');
  assert.equal(nextTickRes.main[1].result.t, 80);

  // Claim on m2.start + 1 (41) succeeds.
  const m2Valid = adjudicateInning(cfg, [ev(1, 41, 'main-achieve', 'm2')]);
  assert.equal(m2Valid.kind, 'normal');
  assert.equal(m2Valid.main[1].result.status, 'achieved');
  assert.equal(m2Valid.main[1].result.t, 41);
});

test('2. D020/A03 parent-end priority over same-tick sub-achieve (achieved and natural-deadline)', () => {
  const cfg = baseConfig();
  // Sub s1 depends on m1 ending with achieved or failed; at t=20 m1 achieves and sub-achieve arrives at t=20 -> expired wins.
  const onAchieve = adjudicateInning(cfg, [
    ev(1, 1, 'request', 's1', 'R', { deadline: 10, parent: 'm1', onParentEnd: ['achieved', 'failed'] }),
    ev(2, 2, 'offer', 's1', 'S', { deadline: 8, challengeLength: 50 }),
    ev(3, 3, 'accept', 's1'),
    ev(4, 20, 'main-achieve', 'm1'),
    ev(5, 20, 'sub-achieve', 's1'),
  ]);
  assert.equal(onAchieve.kind, 'normal');
  assert.equal(onAchieve.main[0].result.status, 'achieved');
  assert.equal(onAchieve.sub[0].result.status, 'expired');
  assert.equal(onAchieve.sub[0].result.cause, 'parent-end');
  assert.equal(onAchieve.sub[0].result.t, 20);

  // At t=40 m1 hits natural deadline (failed) and sub-achieve arrives at t=40 -> expired wins.
  const onDeadline = adjudicateInning(cfg, [
    ev(1, 1, 'request', 's1', 'R', { deadline: 10, parent: 'm1', onParentEnd: ['failed'] }),
    ev(2, 2, 'offer', 's1', 'S', { deadline: 8, challengeLength: 50 }),
    ev(3, 3, 'accept', 's1'),
    ev(4, 40, 'sub-achieve', 's1'),
  ]);
  assert.equal(onDeadline.kind, 'normal');
  assert.equal(onDeadline.main[0].result.status, 'failed');
  assert.equal(onDeadline.sub[0].result.status, 'expired');
  assert.equal(onDeadline.sub[0].result.t, 40);
});

test('3. D020/A03 same-tick sub-interrupt release: low-seq request rejected, high-seq or next-tick allowed', () => {
  const cfg = baseConfig();
  // s1 active at t=3; at t=10 request(seq=4) < sub-interrupt(seq=5) -> s1 interrupted, s2 rejected.
  const lowSeqRejected = adjudicateInning(cfg, [
    ev(1, 1, 'request', 's1', 'R', { deadline: 10 }),
    ev(2, 2, 'offer', 's1', 'S', { deadline: 8, challengeLength: 50 }),
    ev(3, 3, 'accept', 's1'),
    ev(4, 10, 'request', 's2', 'R', { deadline: 20 }),
    ev(5, 10, 'sub-interrupt', 's1', 'S', { cause: 'safety', attribution: 'non-player' }),
  ]);
  assert.equal(lowSeqRejected.kind, 'normal');
  assert.equal(lowSeqRejected.sub.length, 1);
  assert.equal(lowSeqRejected.sub[0].result.status, 'interrupted');
  assert.ok(lowSeqRejected.audit.some((a) => a.seq === 4 && a.why === 'request-ineligible'));

  // At t=10 sub-interrupt(seq=4) < request(seq=5) -> s1 interrupted, s2 allowed.
  const highSeqAllowed = adjudicateInning(cfg, [
    ev(1, 1, 'request', 's1', 'R', { deadline: 10 }),
    ev(2, 2, 'offer', 's1', 'S', { deadline: 8, challengeLength: 50 }),
    ev(3, 3, 'accept', 's1'),
    ev(4, 10, 'sub-interrupt', 's1', 'S', { cause: 'safety', attribution: 'non-player' }),
    ev(5, 10, 'request', 's2', 'R', { deadline: 20 }),
  ]);
  assert.equal(highSeqAllowed.kind, 'normal');
  assert.equal(highSeqAllowed.sub.length, 2);
  assert.equal(highSeqAllowed.sub[0].result.status, 'interrupted');
  assert.equal(highSeqAllowed.sub[1].id, 's2');

  // Next tick t=11 request(seq=5) after t=10 sub-interrupt(seq=4) -> allowed.
  const nextTickAllowed = adjudicateInning(cfg, [
    ev(1, 1, 'request', 's1', 'R', { deadline: 10 }),
    ev(2, 2, 'offer', 's1', 'S', { deadline: 8, challengeLength: 50 }),
    ev(3, 3, 'accept', 's1'),
    ev(4, 10, 'sub-interrupt', 's1', 'S', { cause: 'safety', attribution: 'non-player' }),
    ev(5, 11, 'request', 's2', 'R', { deadline: 20 }),
  ]);
  assert.equal(nextTickAllowed.kind, 'normal');
  assert.equal(nextTickAllowed.sub.length, 2);
});

test('4. D020/A06 terminal classifications: pre-deadline cap -> expired, same-tick cap -> failed/offer-expired/invalid, capture -> expired', () => {
  // Pre-deadline cap (m3 deadline 120 > cap 100) -> expired (undetermined).
  const preDeadlineCap = adjudicateInning(
    baseConfig({
      mainPlan: [
        { id: 'm1', start: 0, deadline: 40 },
        { id: 'm3', start: 80, deadline: 120 },
      ],
    }),
    [],
  );
  assert.equal(preDeadlineCap.kind, 'normal');
  assert.equal(preDeadlineCap.main[1].result.status, 'expired');
  assert.equal(preDeadlineCap.main[1].result.attribution, 'undetermined');

  // Same-tick cap (deadline === 100): active main -> failed, presented sub -> offer-expired, generating sub -> invalid (non-player).
  const cfgSameCap = baseConfig({
    mainPlan: [
      { id: 'm1', start: 0, deadline: 40 },
      { id: 'm2', start: 40, deadline: 100 },
    ],
  });
  const presentedSub = adjudicateInning(cfgSameCap, [
    ev(1, 1, 'request', 's1', 'R', { deadline: 10 }),
    ev(2, 2, 'offer', 's1', 'S', { deadline: 100, challengeLength: 20 }),
  ]);
  assert.equal(presentedSub.main[1].result.status, 'failed');
  assert.equal(presentedSub.sub[0].result.status, 'offer-expired');

  const generatingSub = adjudicateInning(cfgSameCap, [ev(1, 1, 'request', 's1', 'R', { deadline: 100 })]);
  assert.equal(generatingSub.sub[0].result.status, 'invalid');
  assert.equal(generatingSub.sub[0].result.attribution, 'non-player');

  // Capture at t=60 -> active main and active sub both expired.
  const captureEnd = adjudicateInning(baseConfig(), [
    ev(1, 1, 'request', 's1', 'R', { deadline: 10 }),
    ev(2, 2, 'offer', 's1', 'S', { deadline: 8, challengeLength: 80 }),
    ev(3, 3, 'accept', 's1'),
    ev(4, 60, 'capture', null, 'H1'),
  ]);
  assert.equal(captureEnd.reason, 'capture');
  assert.equal(captureEnd.main[1].result.status, 'expired');
  assert.equal(captureEnd.sub[0].result.status, 'expired');
});

test('5. D020/A04 composite B+C without external rejection', () => {
  const cfg = baseConfig();

  // 5a. Pending main-achieve on issue tick (m1.start = 0) is statically ineligible under B.
  const issueTickPending = settleWithBC({
    match: 'm',
    revision: 'r1',
    config: cfg,
    raw: [ev(1, 0, 'main-achieve', 'm1', 'R', { verdict: 'pending' })],
    ledger: emptyLedger(),
  });
  assert.equal(issueTickPending.kind, 'settled');
  assert.equal(issueTickPending.removed.length, 1);
  assert.equal(issueTickPending.result.main[0].result.status, 'failed');

  // 5b. Ghost sub-achieve is statically rejected, while pending request itself is protected (fail-closed).
  const ghostSub = settleWithBC({
    match: 'm',
    revision: 'r1',
    config: cfg,
    raw: [ev(1, 50, 'sub-achieve', 'ghost', 'R', { verdict: 'pending' })],
    ledger: emptyLedger(),
  });
  assert.equal(ghostSub.kind, 'settled');
  assert.equal(ghostSub.removed.length, 1);

  const pendingRequest = settleWithBC({
    match: 'm',
    revision: 'r1',
    config: cfg,
    raw: [
      ev(1, 1, 'request', 's1', 'R', { verdict: 'pending', deadline: 10 }),
      ev(2, 2, 'offer', 's1', 'S', { deadline: 8, challengeLength: 50 }),
      ev(3, 3, 'accept', 's1'),
    ],
    ledger: emptyLedger(),
  });
  assert.equal(pendingRequest.kind, 'review-required');

  // 5c. Redundant later main-achieve settles via C (all-worlds-equal), while earlier unknown claim stays held.
  const redundantLater = settleWithBC({
    match: 'm',
    revision: 'r1',
    config: cfg,
    raw: [
      ev(1, 20, 'main-achieve', 'm1'),
      ev(2, 25, 'main-achieve', 'm1', 'R', { verdict: 'pending' }),
    ],
    ledger: emptyLedger(),
  });
  assert.equal(redundantLater.kind, 'settled');
  assert.equal(redundantLater.proof, 'all-worlds-equal');
  assert.equal(redundantLater.result.main[0].result.t, 20);

  const earlierUnknown = settleWithBC({
    match: 'm',
    revision: 'r1',
    config: cfg,
    raw: [
      ev(1, 19, 'main-achieve', 'm1', 'R', { verdict: 'pending' }),
      ev(2, 20, 'main-achieve', 'm1'),
    ],
    ledger: emptyLedger(),
  });
  assert.equal(earlierUnknown.kind, 'review-required');
  assert.equal(earlierUnknown.why, 'possible-result-change');

  // 5d. Budget exceeded fails closed with ledger untouched.
  const ledger = emptyLedger();
  const budgetExceeded = settleWithBC({
    match: 'm',
    revision: 'r1',
    config: cfg,
    raw: [
      ev(1, 1, 'request', 's1', 'R', { deadline: 10 }),
      ev(2, 2, 'offer', 's1', 'S', { deadline: 8, challengeLength: 50 }),
      ev(3, 3, 'accept', 's1'),
      ev(4, 15, 'sub-achieve', 's1', 'R', { verdict: 'pending', latest: 25, receipt: 25 }),
    ],
    ledger,
    maxWorlds: 4,
  });
  assert.equal(budgetExceeded.kind, 'review-required');
  assert.equal(budgetExceeded.why, 'budget-exceeded');
  assert.equal(budgetExceeded.ledger.settlements.length, 0);

  // 5e. Pending capture and E2 exception are never bypassed by B+C.
  const pendingCapture = settleWithBC({
    match: 'm',
    revision: 'r1',
    config: cfg,
    raw: [ev(1, 50, 'capture', null, 'H1', { verdict: 'pending' })],
    ledger: emptyLedger(),
  });
  assert.equal(pendingCapture.kind, 'review-required');
  assert.equal(pendingCapture.why, 'e2-exception');
});

test('6. D020/A07 protected hard deadline vs wait-window completion boundary', () => {
  // cap (100) + W (10) + V (5) = 115 === hard (115): closedThrough=110, now=115 -> normal cap wins.
  const closedAtHard = adjudicateInning(
    baseConfig({ hard: 115, now: 115, closedThrough: 110 }),
    [],
  );
  assert.equal(closedAtHard.kind, 'normal');
  assert.equal(closedAtHard.reason, 'cap');
  assert.equal(closedAtHard.L, 100);

  // If unclosed (closedThrough=109) at hard=115 -> pending (not forced normal).
  const unclosedAtHard = adjudicateInning(
    baseConfig({ hard: 115, now: 115, closedThrough: 109 }),
    [],
  );
  assert.equal(unclosedAtHard.kind, 'pending');

  // Hard deadline inside competition interval (hard === 100 === cap) -> exception priority.
  const hardAtCap = adjudicateInning(
    baseConfig({ hard: 100, now: 115, closedThrough: 110 }),
    [],
  );
  assert.equal(hardAtCap.kind, 'exception');
  assert.equal(hardAtCap.cause, 'hard-deadline');

  // Pair reservation with wall-clock remaining.
  assert.equal(remaining(0, 295, 15, 10, 0), 270);
  assert.equal(canReservePair(0, 295, 15, 10, 120, 5, 6, 4), true);
  assert.equal(canReservePair(1, 295, 15, 10, 120, 5, 6, 4), false);
  assert.equal(
    comparePairs(
      [
        { pairId: 'p1', inning: 'i1', kind: 'normal', runner: 'A', hunter: 'B', L: 60, T: 100 },
        { pairId: 'p1', inning: 'i2', kind: 'normal', runner: 'B', hunter: 'A', L: 60, T: 100 },
      ],
      ['A', 'B'],
    ),
    'tie',
  );
});

test('7. D020/A05 idempotent ledger settlement, duplicate retry, conflict rejection, and correction log', () => {
  const cfg = baseConfig();
  const raw = [ev(1, 20, 'main-achieve', 'm1')];
  const first = settleWithBC({ match: 'm1', revision: 'v1', config: cfg, raw, ledger: emptyLedger() });
  assert.equal(first.kind, 'settled');
  assert.equal(first.duplicate, false);
  assert.ok(first.emitted.length > 0);

  // Exact retry emits 0 new effects.
  const retry = settleWithBC({ match: 'm1', revision: 'v1', config: cfg, raw, ledger: first.ledger });
  assert.equal(retry.kind, 'settled');
  assert.equal(retry.duplicate, true);
  assert.equal(retry.emitted.length, 0);

  // Conflicting settlement is blocked and requires explicit correct().
  const conflict = settleWithBC({
    match: 'm1',
    revision: 'v1',
    config: cfg,
    raw: [ev(1, 25, 'main-achieve', 'm1')],
    ledger: first.ledger,
  });
  assert.equal(conflict.kind, 'review-required');
  assert.equal(conflict.why, 'settlement-conflict');

  const corrected = correct(first.ledger, {
    match: 'm1',
    inning: 'i1',
    revision: 'v2',
    supersedes: 'v1',
    reason: 'late-audit-evidence',
    evidenceRef: 'audit#42',
    proposedResult: { note: 'review' },
  });
  assert.equal(corrected.corrections.length, 1);
  assert.equal(corrected.corrections[0].status, 'review-required');
  assert.equal(corrected.settlements.length, 1);
});

test('8. Issue #20 completion gate: all permutations of a valid log yield identical settlement', () => {
  const cfg = baseConfig({ hunters: ['H1', 'H2'] });
  const events = [
    ev(1, 1, 'request', 's1', 'R', { deadline: 10 }),
    ev(2, 2, 'offer', 's1', 'S', { deadline: 8, challengeLength: 30 }),
    ev(3, 3, 'accept', 's1'),
    ev(4, 20, 'main-achieve', 'm1'),
    ev(5, 50, 'capture', null, 'H1'),
    ev(6, 50, 'capture', null, 'H2'),
  ];
  const expected = settleWithBC({ match: 'm1', revision: 'v1', config: cfg, raw: events, ledger: emptyLedger() });
  assert.equal(expected.kind, 'settled');
  assert.deepEqual(expected.result.captureTeams, ['H1', 'H2']);

  for (const perm of permutations(events)) {
    const res = settleWithBC({ match: 'm1', revision: 'v1', config: cfg, raw: perm, ledger: emptyLedger() });
    assert.equal(res.kind, 'settled');
    assert.deepEqual(res.result, expected.result);
    assert.deepEqual(res.emitted, expected.emitted);
  }
});

test('9. D020/A02 & A08 contract guards: seq collision rejected and publicFrame excludes private fields', () => {
  const cfg = baseConfig();
  assert.throws(
    () =>
      normalizeLog(cfg, [
        ev(1, 10, 'main-achieve', 'm1'),
        { ...ev(1, 11, 'main-achieve', 'm1'), id: 'e1-alt' },
      ]),
    /receipt seq collision/,
  );

  const frame = publicFrame({
    tick: 10,
    publicPhase: 'active',
    publicMain: { id: 'm1', kind: 'reach', condition: 'kyoto', deadline: 40, secretHint: 'do-not-leak' },
    safetyNotice: 'none',
  });
  assert.equal(frame.main.secretHint, undefined);
});

test('10. P1-1 regression: effect IDs are scoped by match across shared ledger', () => {
  const cfg = baseConfig();
  const raw = [ev(1, 20, 'main-achieve', 'm1')];

  const m1 = settleWithBC({ match: 'm1', revision: 'v1', config: cfg, raw, ledger: emptyLedger() });
  assert.equal(m1.kind, 'settled');
  assert.ok(m1.emitted.length > 0);

  const m2 = settleWithBC({ match: 'm2', revision: 'v1', config: cfg, raw, ledger: m1.ledger });
  assert.equal(m2.kind, 'settled');
  assert.equal(m2.duplicate, false);
  assert.equal(m2.emitted.length, m1.emitted.length);
  const m1Ids = new Set(m1.emitted.map((e) => e.id));
  for (const e of m2.emitted) {
    assert.equal(m1Ids.has(e.id), false);
  }

  const m1Retry = settleWithBC({ match: 'm1', revision: 'v1', config: cfg, raw, ledger: m2.ledger });
  assert.equal(m1Retry.kind, 'settled');
  assert.equal(m1Retry.duplicate, true);
  assert.equal(m1Retry.emitted.length, 0);

  const m2Retry = settleWithBC({ match: 'm2', revision: 'v1', config: cfg, raw, ledger: m2.ledger });
  assert.equal(m2Retry.kind, 'settled');
  assert.equal(m2Retry.duplicate, true);
  assert.equal(m2Retry.emitted.length, 0);
});

test('11. P1-2 regression: hard deadline vs wait-window and closure timestamp boundaries', () => {
  // Review counterexample: s=0, T=100, W=10, V=5, hard=110, now=115, closedThrough=110 -> settleAt=115 > hard=110 -> exception.
  const missedSettle = adjudicateInning(
    baseConfig({ hard: 110, now: 115, closedThrough: 110 }),
    [],
  );
  assert.equal(missedSettle.kind, 'exception');
  assert.equal(missedSettle.cause, 'hard-deadline');

  // Before hard deadline: hard=120, now=115, closedThrough=110 -> normal cap.
  const beforeHard = adjudicateInning(
    baseConfig({ hard: 120, now: 115, closedThrough: 110 }),
    [],
  );
  assert.equal(beforeHard.kind, 'normal');
  assert.equal(beforeHard.reason, 'cap');

  // Exact hard deadline: hard=115, now=115, closedThrough=110 -> normal cap.
  const atHard = adjudicateInning(
    baseConfig({ hard: 115, now: 115, closedThrough: 110 }),
    [],
  );
  assert.equal(atHard.kind, 'normal');
  assert.equal(atHard.reason, 'cap');

  // Later inspection (now=120) when closure completed at closedAt=115 === hard=115 -> normal cap.
  const closedAtExactHard = adjudicateInning(
    baseConfig({ hard: 115, now: 120, closedThrough: 110, closedAt: 115 }),
    [],
  );
  assert.equal(closedAtExactHard.kind, 'normal');
  assert.equal(closedAtExactHard.reason, 'cap');

  // Late closure after hard deadline (closedAt=116 > hard=115) -> exception.
  const closedAfterHard = adjudicateInning(
    baseConfig({ hard: 115, now: 120, closedThrough: 110, closedAt: 116 }),
    [],
  );
  assert.equal(closedAfterHard.kind, 'exception');
  assert.equal(closedAfterHard.cause, 'hard-deadline');

  // Omitting closedAt defaults to now=120 > hard=115 -> exception.
  const defaultClosedAtAfterHard = adjudicateInning(
    baseConfig({ hard: 115, now: 120, closedThrough: 110 }),
    [],
  );
  assert.equal(defaultClosedAtAfterHard.kind, 'exception');
  assert.equal(defaultClosedAtAfterHard.cause, 'hard-deadline');

  // Early capture freeze at t=50 has settleAt=65 <= hard=110 -> normal capture.
  const earlyCapture = adjudicateInning(
    baseConfig({ hard: 110, now: 65, closedThrough: 60, stop: { kind: 'capture', tick: 50 } }),
    [ev(1, 50, 'capture', null, 'H1')],
  );
  assert.equal(earlyCapture.kind, 'normal');
  assert.equal(earlyCapture.reason, 'capture');

  // Re-review counterexample: earlier capture (t=50) before capture stop (t=60) when hard deadline missed (closedAt=76 > hard=75) -> exception with observedCapture.
  const earlierCaptureMissedHardCfg = baseConfig({
    stop: { kind: 'capture', tick: 60 },
    hard: 75,
    now: 80,
    closedThrough: 70,
    closedAt: 76,
  });
  const earlierCaptureMissedHardRaw = [ev(1, 50, 'capture', null, 'H1')];
  const earlierCaptureMissedHard = adjudicateInning(earlierCaptureMissedHardCfg, earlierCaptureMissedHardRaw);
  assert.equal(earlierCaptureMissedHard.kind, 'exception');
  assert.equal(earlierCaptureMissedHard.cause, 'hard-deadline');
  assert.deepEqual(earlierCaptureMissedHard.observedCapture, { tick: 50, teams: ['H1'] });
  assert.deepEqual(earlierCaptureMissedHard.captureTeams, []);
  assert.deepEqual(earlierCaptureMissedHard.effects, []);

  const earlierCaptureBlocked = settleWithBC({
    match: 'm1',
    revision: 'v1',
    config: earlierCaptureMissedHardCfg,
    raw: earlierCaptureMissedHardRaw,
    ledger: emptyLedger(),
  });
  assert.equal(earlierCaptureBlocked.kind, 'review-required');
  assert.equal(earlierCaptureBlocked.why, 'e2-exception');
  assert.equal(earlierCaptureBlocked.ledger.settlements.length, 0);

  // Early capture without stop when hard deadline is missed (bound=100, settleAt=115 > hard=110) -> exception with observedCapture.
  const noStopEarlyCaptureMissedHard = adjudicateInning(
    baseConfig({ hard: 110, now: 115, closedThrough: 110 }),
    [ev(1, 50, 'capture', null, 'H1')],
  );
  assert.equal(noStopEarlyCaptureMissedHard.kind, 'exception');
  assert.equal(noStopEarlyCaptureMissedHard.cause, 'hard-deadline');
  assert.deepEqual(noStopEarlyCaptureMissedHard.observedCapture, { tick: 50, teams: ['H1'] });

  // Timely capture (t=50) preceding safety stop (t=60) with closedAt <= hard -> normal capture.
  const timelyCaptureBeforeSafety = adjudicateInning(
    baseConfig({ stop: { kind: 'safety', tick: 60 }, hard: 75, now: 75, closedThrough: 70, closedAt: 75 }),
    [ev(1, 50, 'capture', null, 'H1')],
  );
  assert.equal(timelyCaptureBeforeSafety.kind, 'normal');
  assert.equal(timelyCaptureBeforeSafety.reason, 'capture');
  assert.equal(timelyCaptureBeforeSafety.terminal, 50);
  assert.deepEqual(timelyCaptureBeforeSafety.captureTeams, ['H1']);

  // Timely capture (t=50) preceding capture stop (t=60) with closedAt === hard (75) inspected later at now=80 -> normal capture.
  const timelyCaptureBeforeCaptureStop = adjudicateInning(
    baseConfig({ stop: { kind: 'capture', tick: 60 }, hard: 75, now: 80, closedThrough: 70, closedAt: 75 }),
    [ev(1, 50, 'capture', null, 'H1')],
  );
  assert.equal(timelyCaptureBeforeCaptureStop.kind, 'normal');
  assert.equal(timelyCaptureBeforeCaptureStop.reason, 'capture');
  assert.equal(timelyCaptureBeforeCaptureStop.terminal, 50);
});

test('12. P1-3 regression: comparePairs rejects incomplete, asymmetric, or duplicate pair sets', () => {
  // Review counterexample: single half-pair must return null.
  assert.equal(
    comparePairs([{ pairId: 'p1', inning: 'i1', kind: 'normal', runner: 'A', hunter: 'B', L: 80, T: 100 }], ['A', 'B']),
    null,
  );

  // Missing inning/pairId identifiers (2 rows or duplicated 4 rows) -> null.
  assert.equal(
    comparePairs(
      [
        { kind: 'normal', runner: 'A', hunter: 'B', L: 80, T: 100 },
        { kind: 'normal', runner: 'B', hunter: 'A', L: 60, T: 100 },
      ],
      ['A', 'B'],
    ),
    null,
  );
  assert.equal(
    comparePairs(
      [
        { kind: 'normal', runner: 'A', hunter: 'B', L: 80, T: 100 },
        { kind: 'normal', runner: 'B', hunter: 'A', L: 60, T: 100 },
        { kind: 'normal', runner: 'A', hunter: 'B', L: 80, T: 100 },
        { kind: 'normal', runner: 'B', hunter: 'A', L: 60, T: 100 },
      ],
      ['A', 'B'],
    ),
    null,
  );

  // Missing only inning or only pairId -> null.
  assert.equal(
    comparePairs(
      [
        { pairId: 'p1', kind: 'normal', runner: 'A', hunter: 'B', L: 80, T: 100 },
        { pairId: 'p1', kind: 'normal', runner: 'B', hunter: 'A', L: 60, T: 100 },
      ],
      ['A', 'B'],
    ),
    null,
  );
  assert.equal(
    comparePairs(
      [
        { inning: 'i1', kind: 'normal', runner: 'A', hunter: 'B', L: 80, T: 100 },
        { inning: 'i2', kind: 'normal', runner: 'B', hunter: 'A', L: 60, T: 100 },
      ],
      ['A', 'B'],
    ),
    null,
  );

  // Role asymmetry (A is runner twice) -> null.
  assert.equal(
    comparePairs(
      [
        { pairId: 'p1', inning: 'i1', kind: 'normal', runner: 'A', hunter: 'B', L: 80, T: 100 },
        { pairId: 'p1', inning: 'i2', kind: 'normal', runner: 'A', hunter: 'B', L: 70, T: 100 },
      ],
      ['A', 'B'],
    ),
    null,
  );

  // Duplicate inning -> null.
  assert.equal(
    comparePairs(
      [
        { pairId: 'p1', inning: 'i1', kind: 'normal', runner: 'A', hunter: 'B', L: 80, T: 100 },
        { pairId: 'p1', inning: 'i1', kind: 'normal', runner: 'B', hunter: 'A', L: 60, T: 100 },
      ],
      ['A', 'B'],
    ),
    null,
  );

  // Incomplete pairId (p1 and p2 each have 1 leg) -> null.
  assert.equal(
    comparePairs(
      [
        { pairId: 'p1', inning: 'i1', kind: 'normal', runner: 'A', hunter: 'B', L: 80, T: 100 },
        { pairId: 'p2', inning: 'i2', kind: 'normal', runner: 'B', hunter: 'A', L: 60, T: 100 },
      ],
      ['A', 'B'],
    ),
    null,
  );

  // Complete 2-pair set with distinct innings and matching pairIds -> returns winner.
  assert.equal(
    comparePairs(
      [
        { pairId: 'p1', inning: 'i1', kind: 'normal', runner: 'A', hunter: 'B', L: 80, T: 100 },
        { pairId: 'p1', inning: 'i2', kind: 'normal', runner: 'B', hunter: 'A', L: 60, T: 100 },
        { pairId: 'p2', inning: 'i3', kind: 'normal', runner: 'A', hunter: 'B', L: 50, T: 100 },
        { pairId: 'p2', inning: 'i4', kind: 'normal', runner: 'B', hunter: 'A', L: 50, T: 100 },
      ],
      ['A', 'B'],
    ),
    'A',
  );
});

test('13. P2-4 regression: exception terminal records interrupted missions without normal score/effects', () => {
  const cfg = baseConfig({ stop: { kind: 'safety', tick: 50 } });
  const safetyStop = adjudicateInning(cfg, [
    ev(1, 20, 'main-achieve', 'm1'),
    ev(2, 25, 'request', 's1', 'R', { deadline: 35 }),
    ev(3, 26, 'offer', 's1', 'S', { deadline: 34, challengeLength: 40 }),
    ev(4, 27, 'accept', 's1'),
  ]);
  assert.equal(safetyStop.kind, 'exception');
  assert.equal(safetyStop.cause, 'safety');
  assert.equal(safetyStop.score, null);
  assert.deepEqual(safetyStop.effects, []);
  assert.equal(safetyStop.provisional, false);
  assert.equal(safetyStop.main[0].result.status, 'achieved');
  assert.equal(safetyStop.main[1].result.status, 'interrupted');
  assert.equal(safetyStop.sub[0].result.status, 'interrupted');

  // Unresolved evidence in exception keeps provisional=true and does not confirm pending sub-achieve.
  const provisionalExc = adjudicateInning(cfg, [
    ev(1, 20, 'main-achieve', 'm1'),
    ev(2, 25, 'request', 's1', 'R', { deadline: 35 }),
    ev(3, 26, 'offer', 's1', 'S', { deadline: 34, challengeLength: 40 }),
    ev(4, 27, 'accept', 's1'),
    ev(5, 30, 'sub-achieve', 's1', 'R', { verdict: 'pending' }),
    ev(6, 40, 'capture', null, 'H1', { verdict: 'pending' }),
  ]);
  assert.equal(provisionalExc.kind, 'exception');
  assert.equal(provisionalExc.provisional, true);
  assert.ok(provisionalExc.unresolved.length >= 2);
  assert.equal(provisionalExc.sub[0].result.status, 'interrupted');
  assert.deepEqual(provisionalExc.effects, []);

  const blocked = settleWithBC({
    match: 'm1',
    revision: 'v1',
    config: cfg,
    raw: [
      ev(1, 20, 'main-achieve', 'm1'),
      ev(2, 30, 'capture', null, 'H1', { verdict: 'pending' }),
    ],
    ledger: emptyLedger(),
  });
  assert.equal(blocked.kind, 'review-required');
  assert.equal(blocked.why, 'e2-exception');
  assert.equal(blocked.ledger.settlements.length, 0);
});

test('14. P2-5 regression: overlapping mainPlan rejected while unsorted non-overlapping handoff works', () => {
  assert.throws(
    () =>
      normalizeLog(
        baseConfig({
          mainPlan: [
            { id: 'm1', start: 0, deadline: 40 },
            { id: 'm2', start: 20, deadline: 60 },
          ],
        }),
        [],
      ),
    /main plan overlap/,
  );

  assert.throws(
    () =>
      normalizeLog(
        baseConfig({
          mainPlan: [
            { id: 'm1', start: 0, deadline: 40 },
            { id: 'm2', start: 0, deadline: 50 },
          ],
        }),
        [],
      ),
    /main plan overlap/,
  );

  // Unsorted but non-overlapping [40, 80) and [0, 40) is accepted.
  const handoff = adjudicateInning(
    baseConfig({
      mainPlan: [
        { id: 'm2', start: 40, deadline: 80 },
        { id: 'm1', start: 0, deadline: 40 },
      ],
    }),
    [ev(1, 41, 'main-achieve', 'm2')],
  );
  assert.equal(handoff.kind, 'normal');
  assert.equal(handoff.main[0].result.status, 'failed');
  assert.equal(handoff.main[1].result.status, 'achieved');
});

test('15. P3-6 regression: composite B+C with multiple unresolved, parent-end dependency, and retries', () => {
  const cfg = baseConfig();

  // 15a. Multiple unresolved: static-ineligible issue-tick claim (B) + redundant late claim (C) -> settled.
  const combinedBC = settleWithBC({
    match: 'm1',
    revision: 'v1',
    config: cfg,
    raw: [
      ev(1, 0, 'main-achieve', 'm1', 'R', { verdict: 'pending' }),
      ev(2, 20, 'main-achieve', 'm1'),
      ev(3, 25, 'main-achieve', 'm1', 'R', { verdict: 'pending', latest: 26, receipt: 26 }),
    ],
    ledger: emptyLedger(),
  });
  assert.equal(combinedBC.kind, 'settled');
  assert.equal(combinedBC.proof, 'all-worlds-equal');
  assert.equal(combinedBC.removed.length, 1);
  assert.equal(combinedBC.result.main[0].result.t, 20);

  // 15b. Product of multiple unresolved intervals exceeding maxWorlds fails closed.
  const multiBudget = settleWithBC({
    match: 'm1',
    revision: 'v1',
    config: cfg,
    raw: [
      ev(1, 20, 'main-achieve', 'm1'),
      ev(2, 25, 'main-achieve', 'm1', 'R', { verdict: 'pending', latest: 27, receipt: 27 }),
      ev(3, 41, 'main-achieve', 'm2'),
      ev(4, 45, 'main-achieve', 'm2', 'R', { verdict: 'pending', latest: 47, receipt: 47 }),
    ],
    ledger: emptyLedger(),
    maxWorlds: 8,
  });
  assert.equal(multiBudget.kind, 'review-required');
  assert.equal(multiBudget.why, 'budget-exceeded');
  assert.equal(multiBudget.ledger.settlements.length, 0);

  // 15c. Parent-end dependency: sub-achieve interval [20, 22] at/after parent end (20) -> all worlds equal (expired).
  const parentEndAfter = settleWithBC({
    match: 'm1',
    revision: 'v1',
    config: cfg,
    raw: [
      ev(1, 1, 'request', 's1', 'R', { deadline: 10, parent: 'm1', onParentEnd: ['achieved'] }),
      ev(2, 2, 'offer', 's1', 'S', { deadline: 8, challengeLength: 50 }),
      ev(3, 3, 'accept', 's1'),
      ev(4, 20, 'main-achieve', 'm1'),
      ev(5, 20, 'sub-achieve', 's1', 'R', { verdict: 'pending', latest: 22, receipt: 22 }),
    ],
    ledger: emptyLedger(),
  });
  assert.equal(parentEndAfter.kind, 'settled');
  assert.equal(parentEndAfter.proof, 'all-worlds-equal');
  assert.equal(parentEndAfter.result.sub[0].result.status, 'expired');
  assert.equal(parentEndAfter.result.sub[0].result.cause, 'parent-end');

  // Crossing parent end [19, 21] can achieve at 19 or expire at 20 -> possible-result-change.
  const parentEndCrossing = settleWithBC({
    match: 'm1',
    revision: 'v1',
    config: cfg,
    raw: [
      ev(1, 1, 'request', 's1', 'R', { deadline: 10, parent: 'm1', onParentEnd: ['achieved'] }),
      ev(2, 2, 'offer', 's1', 'S', { deadline: 8, challengeLength: 50 }),
      ev(3, 3, 'accept', 's1'),
      ev(4, 20, 'main-achieve', 'm1'),
      ev(5, 19, 'sub-achieve', 's1', 'R', { verdict: 'pending', latest: 21, receipt: 21 }),
    ],
    ledger: emptyLedger(),
  });
  assert.equal(parentEndCrossing.kind, 'review-required');
  assert.equal(parentEndCrossing.why, 'possible-result-change');

  // 15d. Permutations with duplicate retry + pending claim produce identical settled result.
  const retryEvents = [
    ev(1, 20, 'main-achieve', 'm1'),
    { ...ev(2, 20, 'main-achieve', 'm1'), id: 'e1', receipt: 21, resolvedAt: 21 },
    ev(3, 25, 'main-achieve', 'm1', 'R', { verdict: 'pending', latest: 26, receipt: 26 }),
    ev(4, 41, 'main-achieve', 'm2'),
  ];
  const baseRetry = settleWithBC({
    match: 'm1',
    revision: 'v1',
    config: cfg,
    raw: retryEvents,
    ledger: emptyLedger(),
  });
  assert.equal(baseRetry.kind, 'settled');
  assert.equal(baseRetry.proof, 'all-worlds-equal');
  for (const perm of permutations(retryEvents)) {
    const res = settleWithBC({
      match: 'm1',
      revision: 'v1',
      config: cfg,
      raw: perm,
      ledger: emptyLedger(),
    });
    assert.equal(res.kind, 'settled');
    assert.deepEqual(res.result, baseRetry.result);
    assert.deepEqual(res.emitted, baseRetry.emitted);
  }
});
