// Deterministic G7 fixtures for one planned pair or M1 cycle.
import assert from 'node:assert/strict';
import { comparePairs, emptyLedger, remaining, settleWithBC } from '../../../engine/adjudication/adjudicate.mjs';
import { independentAllocation, nextM1, rankM1 } from '../../three-team-d021-contract/contract.mjs';

const syntheticTiming = { T: 20, h0: 4, W: 3, V: 2, fixedReserve: 7, unusedBuffer: 3 };

function nextPair(teams, history, available, need) {
  if (available < need) {
    return { kind: history.length % 2 === 0 ? 'normal-end' : 'hold', candidates: [] };
  }
  return { kind: 'candidate-only', candidates: teams.filter(team => team !== history.at(-1)) };
}

function verifySequence({
  id, teams, totalDeadline, plan, expected, expectedRank, expectedPoints, timing = syntheticTiming,
  coefficients = null, expectedMainWindows,
}) {
  const revision = 'v1';
  const { T, h0, W, V, fixedReserve, unusedBuffer, mainPeriod = T, mainDuration = 5 } = timing;
  const worst = T + h0 + W + V;
  const hard = totalDeadline - fixedReserve - unusedBuffer;
  let ledger = emptyLedger();
  let previousNow = 0;
  let runner = teams[0];
  let rank = null;
  const history = [];
  const pair = [];
  const runnerTotals = Object.fromEntries(teams.map(team => [team, 0n]));
  const hunterTotals = { ...runnerTotals };
  const steps = [];

  for (const [index, fixture] of plan.entries()) {
    assert.ok(runner, `${id} has no permitted continuation`);
    const { captureBy = [], captureAt = 10, advanceTo, nowOffset = T + W + V, ready = true, safety = false } = fixture;
    const inning = `i${index + 1}`;
    const s = previousNow + h0;
    const now = s + nowOffset;
    const hunters = teams.filter(team => team !== runner);
    const mainPlan = [];
    for (let offset = 0; offset + mainDuration <= T; offset += mainPeriod) {
      const id = mainPlan.length === 0 ? 'main' : `main-${mainPlan.length + 1}`;
      mainPlan.push({ id, start: s + offset, deadline: s + offset + mainDuration });
    }
    if (expectedMainWindows) {
      assert.deepStrictEqual(mainPlan.map(({ start, deadline }) => [start - s, deadline - s]), expectedMainWindows,
        `${id}: main clock and cutoff at ${inning}`);
    }
    const config = {
      inning, s, T, W, V, now, closedThrough: Math.min(now, s + T + W), hard,
      stop: safety ? { tick: s + 8, kind: 'safety' } : null,
      runner, hunters, systemActors: ['SYSTEM'], mainPlan,
    };
    const raw = captureBy.map((actor, order) => ({
      gate: true, inning, id: `e${order + 1}`, seq: order + 1, tick: s + captureAt,
      receipt: s + captureAt, verdict: 'verified', resolvedAt: s + captureAt, kind: 'capture', target: null, actor,
    }));
    const settlementInput = { match: id, revision, config, raw, ledger };
    const source = settleWithBC(settlementInput);
    ledger = source.ledger;
    const available = remaining(now, totalDeadline, fixedReserve, unusedBuffer);
    let transition = { kind: 'hold', candidates: [] };
    let need = null;

    if (source.kind === 'settled') {
      history.push(runner);
      need = (teams.length - history.length % teams.length) * worst;
      if (teams.length === 2) {
        const { result } = source;
        pair.push({ pairId: 'p1', inning, kind: result.kind, runner, hunter: hunters[0], L: result.L, T: result.T });
        transition = nextPair(teams, history, available, need);
      } else {
        const { result } = source;
        // Research points use integer numerators with a common denominator of 2*T.
        // The allocation helper requires a positive input even for a cap, where it always returns zero.
        const pool = coefficients && result.reason === 'capture' ? coefficients.Q * BigInt(T - result.L) : 3n;
        const allocation = independentAllocation({ teams, runner, source, match: id, inning, revision, Q: pool });
        assert.equal(allocation.kind, 'candidate-only', `${id}: D021 allocation`);
        runnerTotals[runner] += coefficients ? 2n * coefficients.K * BigInt(result.L) : BigInt(fixture.runnerPointsTwice);
        for (const team of teams) hunterTotals[team] += allocation.pointsTwice[team];
        transition = nextM1({ teams, history, remaining: BigInt(available), worst: BigInt(worst) });
      }
      if (!ready && transition.kind === 'candidate-only') transition = { kind: 'hold', candidates: [] };
      if (transition.kind === 'normal-end') {
        rank = teams.length === 2
          ? comparePairs(pair, teams)
          : rankM1({ teams, history, runnerTotals, hunterTotals, normal: true }).groups;
      }
    }

    const observed = {
      role: runner, start: s, now, available, need, settlement: source.kind,
      result: source.result?.reason ?? null, transition: transition.kind, candidates: transition.candidates,
      mainEnd: source.emitted[0]?.payload.t ?? null, applied: ledger.settlements.length,
    };
    assert.deepStrictEqual(observed, expected[index], `${id}: ${inning}`);
    steps.push({ settlementInput, ready, expected: expected[index], observed });

    if (advanceTo === undefined) {
      assert.equal(index, plan.length - 1, `${id} sequence stops at ${inning}`);
      break;
    }
    assert.equal(transition.kind, 'candidate-only', `${id}: role change requires prior settlement and safety`);
    assert.ok(transition.candidates.includes(advanceTo), `${id}: invalid next runner ${advanceTo}`);
    runner = advanceTo;
    previousNow = now;
  }

  assert.deepStrictEqual(rank, expectedRank, `${id}: match rank`);
  const points = teams.length === 3 ? { runnerTotals, hunterTotals } : null;
  if (expectedPoints) assert.deepStrictEqual(points, expectedPoints, `${id}: shared capture points and runner inputs`);
  return { id, teams, totalDeadline, timing, coefficients, plan, steps, rank, expectedRank, points, expectedMainWindows };
}

const two = ['A', 'B'];
const three = ['A', 'B', 'C'];
const normalPair = {
  id: 'complete-pair', teams: two, totalDeadline: 69,
  plan: [{ captureBy: ['B'], advanceTo: 'B' }, {}],
  expected: [
    { role: 'A', start: 4, now: 29, available: 30, need: 29, settlement: 'settled', result: 'capture', transition: 'candidate-only', candidates: ['B'], mainEnd: 9, applied: 1 },
    { role: 'B', start: 33, now: 58, available: 1, need: 58, settlement: 'settled', result: 'cap', transition: 'normal-end', candidates: [], mainEnd: 38, applied: 2 },
  ],
  expectedRank: 'B',
};
const cycle = {
  id: 'complete-cycle', teams: three, totalDeadline: 98,
  plan: [
    { captureBy: ['B'], runnerPointsTwice: 6, advanceTo: 'C' },
    { captureBy: ['A', 'B'], runnerPointsTwice: 4, advanceTo: 'B' },
    { runnerPointsTwice: 8 },
  ],
  expected: [
    { role: 'A', start: 4, now: 29, available: 59, need: 58, settlement: 'settled', result: 'capture', transition: 'candidate-only', candidates: ['B', 'C'], mainEnd: 9, applied: 1 },
    { role: 'C', start: 33, now: 58, available: 30, need: 29, settlement: 'settled', result: 'capture', transition: 'candidate-only', candidates: ['B'], mainEnd: 38, applied: 2 },
    { role: 'B', start: 62, now: 87, available: 1, need: 87, settlement: 'settled', result: 'cap', transition: 'normal-end', candidates: [], mainEnd: 67, applied: 3 },
  ],
  expectedRank: [['B'], ['A'], ['C']],
  expectedPoints: { runnerTotals: { A: 6n, B: 8n, C: 4n }, hunterTotals: { A: 3n, B: 9n, C: 0n } },
};
const tie = {
  ...cycle, id: 'tied-cycle', plan: [...cycle.plan.slice(0, 2), { runnerPointsTwice: 3 }],
  expectedRank: [['A', 'B'], ['C']],
  expectedPoints: { ...cycle.expectedPoints, runnerTotals: { A: 6n, B: 3n, C: 4n } },
};
const extraCycle = {
  ...cycle, id: 'room-for-another-cycle', totalDeadline: 184, expectedRank: null,
  expected: [
    { ...cycle.expected[0], available: 145 },
    { ...cycle.expected[1], available: 116 },
    { ...cycle.expected[2], available: 87, transition: 'candidate-only', candidates: ['A', 'C'] },
  ],
};

const cases = [normalPair, cycle, tie, extraCycle];
for (const full of [normalPair, cycle]) {
  const base = { teams: full.teams, totalDeadline: full.totalDeadline, expectedRank: null };
  const { advanceTo, ...opening } = full.plan[0];
  const first = full.expected[0];
  const hold = { transition: 'hold', candidates: [] };
  const prefix = `${full.teams.length}-team`;
  cases.push(
    { ...full, id: `${prefix}-finish-at-hard-deadline`,
      plan: [{ ...full.plan[0], nowOffset: 26 }, ...full.plan.slice(1)],
      expected: full.expected.map((step, index) => ({
        ...step, start: step.start + Number(index > 0), now: step.now + 1,
        available: step.available - 1, mainEnd: step.mainEnd + Number(index > 0),
      })) },
    { ...base, id: `${prefix}-exact-reservation`, plan: [{ ...opening, nowOffset: 26 }],
      expected: [{ ...first, now: 30, available: first.available - 1 }] },
    { ...base, id: `${prefix}-short-reservation`, plan: [{ ...opening, nowOffset: 27 }],
      expected: [{ ...first, now: 31, available: first.available - 2, ...hold }] },
    { ...base, id: `${prefix}-preparation-unconfirmed`, plan: [{ ...opening, ready: false }],
      expected: [{ ...first, ...hold }] },
    { ...base, id: `${prefix}-pending`, plan: [{ ...opening, nowOffset: 11 }],
      expected: [{ ...first, now: 15, available: first.available + 14, need: null, settlement: 'pending',
        result: null, mainEnd: null, applied: 0, ...hold }] },
    { ...base, id: `${prefix}-safety-stop`, plan: [{ ...opening, safety: true }],
      expected: [{ ...first, need: null, settlement: 'review-required',
        result: null, mainEnd: null, applied: 0, ...hold }] },
  );
}

const researchTiming = { h0: 600, W: 30, V: 15, fixedReserve: 900, unusedBuffer: 600,
  mainPeriod: 1800, mainDuration: 1200 };
const researchPoints = { K: 8n, Q: 8n };
cases.push({
  id: 'research-complete-pair', teams: two, totalDeadline: 23400, timing: { ...researchTiming, T: 7200 },
  expectedMainWindows: [[0, 1200], [1800, 3000], [3600, 4800], [5400, 6600]],
  plan: [{ captureBy: ['B'], captureAt: 3600, advanceTo: 'B' }, {}],
  expected: [
    { role: 'A', start: 600, now: 7845, available: 14055, need: 7845, settlement: 'settled', result: 'capture', transition: 'candidate-only', candidates: ['B'], mainEnd: 1800, applied: 1 },
    { role: 'B', start: 8445, now: 15690, available: 6210, need: 15690, settlement: 'settled', result: 'cap', transition: 'normal-end', candidates: [], mainEnd: 9645, applied: 2 },
  ],
  expectedRank: 'B',
}, {
  id: 'research-complete-cycle', teams: three, totalDeadline: 23400, timing: { ...researchTiming, T: 5400 },
  coefficients: researchPoints, expectedMainWindows: [[0, 1200], [1800, 3000], [3600, 4800]],
  plan: [
    { captureBy: ['B'], captureAt: 1350, advanceTo: 'C' },
    { captureBy: ['A', 'B'], captureAt: 2700, advanceTo: 'B' },
    {},
  ],
  expected: [
    { role: 'A', start: 600, now: 6045, available: 15855, need: 12090, settlement: 'settled', result: 'capture', transition: 'candidate-only', candidates: ['B', 'C'], mainEnd: 1800, applied: 1 },
    { role: 'C', start: 6645, now: 12090, available: 9810, need: 6045, settlement: 'settled', result: 'capture', transition: 'candidate-only', candidates: ['B'], mainEnd: 7845, applied: 2 },
    { role: 'B', start: 12690, now: 18135, available: 3765, need: 18135, settlement: 'settled', result: 'cap', transition: 'normal-end', candidates: [], mainEnd: 13890, applied: 3 },
  ],
  expectedRank: [['B'], ['C'], ['A']],
  expectedPoints: { runnerTotals: { A: 21600n, B: 86400n, C: 43200n }, hunterTotals: { A: 21600n, B: 86400n, C: 0n } },
});

const results = cases.map(verifySequence);
console.log(JSON.stringify({
  settings: 'synthetic-sequences-v2', scenarios: results.length,
  decisions: results.reduce((sum, result) => sum + result.steps.length, 0), results,
}, (_key, value) => typeof value === 'bigint' ? value.toString() : value, 2));
