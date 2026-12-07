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
        { kind: 'normal', runner: 'A', hunter: 'B', L: 60, T: 100 },
        { kind: 'normal', runner: 'B', hunter: 'A', L: 60, T: 100 },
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
