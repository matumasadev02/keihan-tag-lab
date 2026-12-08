// Synthetic G7 fixtures using the D020 reference implementation.
import assert from 'node:assert/strict';
import { comparePairs, emptyLedger, publicFrame, remaining, settleWithBC } from '../../../engine/adjudication/adjudicate.mjs';

const checks = [];
const logs = [];
const rows = [];
function check(name, actual, expected) {
  assert.deepStrictEqual(actual, expected, name);
  checks.push(name);
}

const reservation = { totalDeadline: 400, fixedReserve: 7, unusedBuffer: 3, h0: 5 };
function fitsNewFullUnit(config, teamCount, { totalDeadline, fixedReserve, unusedBuffer, h0 }) {
  return remaining(config.now, totalDeadline, fixedReserve, unusedBuffer)
    >= teamCount * (config.T + h0 + config.W + config.V);
}

for (const teamCount of [2, 3]) {
  const match = `m${teamCount}`;
  const revision = 'v1';
  const config = {
    inning: `i${teamCount}`, s: 0, T: 100, W: 10, V: 5, now: 115, closedThrough: 110,
    hard: reservation.totalDeadline - reservation.fixedReserve - reservation.unusedBuffer,
    stop: null, runner: 'T1', hunters: teamCount === 2 ? ['T2'] : ['T2', 'T3'],
    systemActors: ['S'], mainPlan: [{ id: 'm1', start: 0, deadline: 40 }],
  };
  const event = (seq, tick, kind, target, actor) => ({
    gate: true, inning: config.inning, id: `e${seq}`, seq, tick, receipt: tick, verdict: 'verified',
    resolvedAt: tick, kind, target, actor,
  });
  const raw = [event(1, 20, 'main-achieve', 'm1', 'T1'), event(2, 50, 'capture', null, 'T2')];
  const input = { match, revision, config, raw, ledger: emptyLedger() };

  const endRecord = (status, t, cause) => ({
    id: JSON.stringify([match, config.inning, 'main', 'm1', 'end']),
    payload: { kind: 'd020-end-record', type: 'main', entity: 'm1', status, t, cause, attribution: 'undetermined' },
  });
  const captureExpected = {
    kind: 'settled', why: null, reason: 'capture', terminal: 50, share: [{ team: 'T2', fraction: 1 }],
    newFullUnitReservationCandidate: teamCount === 2, settlementCount: 1,
    endRecords: [endRecord('achieved', 20, 'verified-achievement')],
  };
  const capExpected = {
    ...captureExpected, reason: 'cap', terminal: 100, share: [],
    endRecords: [endRecord('failed', 40, 'natural-deadline')],
  };
  const pendingExpected = {
    kind: 'pending', why: 'watermark', reason: null, terminal: null, share: null,
    newFullUnitReservationCandidate: false, settlementCount: 0, endRecords: [],
  };

  function runCase(id, settlementInput, expected) {
    const result = settleWithBC(settlementInput);
    const settled = result.kind === 'settled';
    const captureTeams = settled ? result.result.captureTeams : [];
    const observed = {
      kind: result.kind,
      why: result.why ?? null,
      reason: result.result?.reason ?? null,
      terminal: result.result?.terminal ?? null,
      share: settled ? captureTeams.map(team => ({ team, fraction: 1 / captureTeams.length })) : null,
      newFullUnitReservationCandidate: settled && fitsNewFullUnit(settlementInput.config, teamCount, reservation),
      settlementCount: result.ledger.settlements.length,
      endRecords: result.emitted,
    };
    check(`${teamCount}-${id}`, observed, expected);
    logs.push({ settings: 'synthetic-v1', id, teamCount, settlementInput, reservation, expected, observed });
    rows.push({
      teams: teamCount, id, kind: observed.kind, emitted: observed.endRecords.length, terminal: observed.terminal,
      share: observed.share, newFullUnitReservationCandidate: observed.newFullUnitReservationCandidate,
    });
    return result;
  }

  const capture = runCase('capture', input, captureExpected);
  runCase('cap', { ...input, raw: [] }, capExpected);
  const pending = runCase('pending', {
    ...input, config: { ...config, now: 51, closedThrough: 51 },
  }, pendingExpected);
  runCase('resolved', { ...input, ledger: pending.ledger }, captureExpected);
  runCase('safety', {
    ...input, config: { ...config, stop: { tick: 45, kind: 'safety' } },
  }, { ...pendingExpected, kind: 'review-required', why: 'e2-exception' });
  if (teamCount === 3) {
    runCase('simultaneous', { ...input, raw: [...raw, event(3, 50, 'capture', null, 'T3')] }, {
      ...captureExpected, share: [{ team: 'T2', fraction: 0.5 }, { team: 'T3', fraction: 0.5 }],
    });
  }

  const ledgerBeforeRetry = structuredClone(capture.ledger);
  const retry = settleWithBC({ ...input, ledger: capture.ledger });
  check(`${teamCount}-retry`, {
    kind: retry.kind, duplicate: retry.duplicate, emitted: retry.emitted,
    ledger: retry.ledger, inputLedger: capture.ledger,
  }, {
    kind: 'settled', duplicate: true, emitted: [], ledger: ledgerBeforeRetry, inputLedger: ledgerBeforeRetry,
  });

  const boundaryDeadline = teamCount === 2 ? 365 : 485;
  check(`${teamCount}-reservation-boundary`, [-1, 0, 1].map(offset => fitsNewFullUnit(config, teamCount, {
    ...reservation, totalDeadline: boundaryDeadline + offset,
  })), [false, true, true]);
}

const pair = [
  { pairId: 'p', inning: 'a', kind: 'normal', runner: 'A', hunter: 'B', L: 50, T: 100 },
  { pairId: 'p', inning: 'b', kind: 'normal', runner: 'B', hunter: 'A', L: 100, T: 100 },
];
const rank = comparePairs(pair, ['A', 'B']);
check('pair-ranking', rank, 'B');
check('incomplete-pair', comparePairs(pair.slice(0, 1), ['A', 'B']), null);

function exit({ balance, safety }) {
  return { safetyNotice: safety ? 'stop' : null, exitAllowed: safety || balance > 0 };
}
const safeExit = exit({ balance: 0, safety: true });
check('zero-balance-safety', safeExit, { safetyNotice: 'stop', exitAllowed: true });

const publicInput = {
  tick: 4, publicMain: { id: 'm1', kind: 'example', condition: 'fixed', deadline: 40 }, publicPhase: 'running',
};
const publicPair = [
  publicFrame({ ...publicInput, privateSub: 'accepted', balance: 4, recipient: 'H1' }),
  publicFrame({ ...publicInput, privateSub: null, balance: 0, recipient: 'H2' }),
];
const expectedFrame = {
  tick: 4, publicPhase: 'running', main: { id: 'm1', kind: 'example', condition: 'fixed', deadline: 40 },
  safetyNotice: null,
};
check('private-pair', publicPair, [expectedFrame, expectedFrame]);

console.log(JSON.stringify({ checks, rows, logs, extra: { pair, rank, safeExit, publicPair } }, null, 2));
