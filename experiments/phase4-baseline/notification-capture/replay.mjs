import assert from 'node:assert/strict';
import { adjudicateInning, publicFrame } from '../../../engine/adjudication/adjudicate.mjs';

const settings = {
  match: 'synthetic', inning: 'i1', runner: 'R', hunters: ['H1', 'H2'],
  s: 0, T: 20, W: 3, V: 2, hard: 40, now: 25, closedThrough: 23,
  slots: [4, 8, 12], approvedAttributes: ['station-zone'],
  main: { id: 'm1', kind: 'example', condition: 'synthetic', deadline: 4 },
};
const cap = settings.s + settings.T;
const boundary = Math.min(cap, settings.hard);
const trusted = { inning: settings.inning, verified: true };
const ongoing = (through, receipt = through) => ({ ...trusted, kind: 'continuity', through, receipt });
const result = (status, responsibility, attributes = [], receipt = 5) =>
  ({ ...trusted, kind: 'result', target: settings.main.id, status, responsibility, attributes, receipt });
const capture = (patch = {}) => ({
  ...trusted, kind: 'capture', id: 'c1', seq: 1, actor: 'H1', tick: 8, receipt: 8,
  communication: 'available', place: 'station', facility: 'permitted',
  encounter: 'verified', location: 'same', error: 'bounded', ...patch,
});
const safety = { ...trusted, kind: 'safety', tick: 8, receipt: 9 };
const failed = result('failed', 'player', ['station-zone', 'private-location']);

function classifyCapture(report) {
  if (report.communication !== 'available') return 'hold';
  if (!settings.hunters.includes(report.actor) || report.verified === false
      || report.facility === 'prohibited' || report.encounter === 'denied' || report.location === 'different') {
    return 'invalid';
  }
  if (report.tick < settings.s || report.tick >= boundary || report.receipt < report.tick
      || report.receipt >= boundary || report.receipt - report.tick > settings.W) return 'invalid';
  return report.verified === true && report.place === 'station' && report.facility === 'permitted'
    && report.encounter === 'verified' && report.location === 'same' && report.error === 'bounded'
    ? 'eligible'
    : 'hold';
}

function projectMain(events, publicStops, slot) {
  if (slot < settings.main.deadline || slot >= boundary) return null;
  const prefix = events.filter(event => event.receipt <= slot && event.verified === true);
  if (publicStops.some(stop => stop.tick <= slot && stop.receipt <= slot)) return null;
  if (!prefix.some(event => event.kind === 'continuity' && event.through === slot && event.through <= event.receipt)) {
    return null;
  }

  const known = prefix.filter(event => event.kind === 'result' && event.target === settings.main.id);
  const verdicts = new Set(known.map(({ status, responsibility }) => JSON.stringify([status, responsibility])));
  const statuses = new Set(known.map(event => event.status));
  const status = statuses.size === 1 ? [...statuses][0] : 'pending';
  const attributes = settings.approvedAttributes.filter(attribute =>
    verdicts.size === 1 && status === 'failed'
    && known.every(event => event.responsibility === 'player' && event.attributes.includes(attribute)));
  return {
    recipients: settings.hunters,
    ...publicFrame({ tick: slot, publicMain: settings.main, publicPhase: 'running' }),
    status,
    attributes,
  };
}

function replay(input, now = settings.now, closedThrough = settings.closedThrough) {
  const events = input.filter(event => event.inning === settings.inning);
  const localStops = events.filter(event =>
    event.kind === 'safety' && event.verified === true && event.tick <= now);
  const captures = events.filter(event => event.kind === 'capture' && event.receipt <= now)
    .map(report => ({ report, classification: classifyCapture(report) }));
  const eligible = captures.filter(({ classification }) => classification === 'eligible');
  const captureStops = eligible.map(({ report }) =>
    ({ kind: 'capture', tick: report.receipt, receipt: report.receipt }));
  const publicStops = [...localStops, ...captureStops];
  const stop = publicStops.toSorted((left, right) => left.tick - right.tick)[0] ?? null;

  // Local safety wins adjudication without erasing a capture already received by the publisher.
  const activeCaptures = eligible.filter(({ report }) => !localStops.some(safety => safety.tick <= report.receipt));
  const raw = activeCaptures.map(({ report }) => ({
    gate: true, inning: report.inning, id: report.id, seq: report.seq,
    tick: report.tick, receipt: report.receipt, resolvedAt: report.receipt,
    verdict: 'verified', kind: 'capture', target: null, actor: report.actor,
  }));
  const decision = adjudicateInning({
    ...settings, now, closedThrough, mainPlan: [], systemActors: ['S'], stop,
  }, raw);
  return {
    captureClassifications: captures.map(({ classification }) => classification),
    stop,
    outcome: {
      kind: decision.kind, terminal: decision.terminal ?? null,
      captureTeams: decision.captureTeams ?? [], score: decision.score ?? null,
    },
    mission: settings.slots.filter(slot => slot <= now).flatMap(slot => projectMain(events, publicStops, slot) ?? []),
    localSafetyTicks: localStops.map(event => event.tick),
    safetyNotices: localStops.filter(event => event.receipt <= now).map(event =>
      publicFrame({ tick: event.receipt, publicMain: null, publicPhase: 'safety', safetyNotice: 'stop' })),
  };
}

const cases = [
  ['approved-attribute-only', [ongoing(8), failed], [{ tick: 8, status: 'failed', attributes: ['station-zone'] }]],
  ['delayed-proof', [ongoing(4), failed, ongoing(8, 9), ongoing(12)], [
    { tick: 4, status: 'pending', attributes: [] }, { tick: 12, status: 'failed', attributes: ['station-zone'] },
  ]],
  ['held-responsibility', [ongoing(8), result('failed', 'undetermined', ['station-zone'])], [
    { tick: 8, status: 'failed', attributes: [] },
  ]],
  ['contradictory-responsibility', [ongoing(8), failed, result('failed', 'non-player', ['station-zone'])], [
    { tick: 8, status: 'failed', attributes: [] },
  ]],
  ['contradictory-results', [ongoing(8), failed, result('achieved', 'player', ['station-zone'])], [
    { tick: 8, status: 'pending', attributes: [] },
  ]],
  ['wrong-mission', [ongoing(8), { ...failed, target: 'm0' }], [{ tick: 8, status: 'pending', attributes: [] }]],
  ['held-capture', [ongoing(8), failed, capture({ encounter: 'unknown' })], [
    { tick: 8, status: 'failed', attributes: ['station-zone'] },
  ]],
  ['disconnected-capture', [ongoing(8), failed, capture({ communication: 'missing' })], [
    { tick: 8, status: 'failed', attributes: ['station-zone'] },
  ]],
  ['ineligible-capture', [capture({ facility: 'prohibited' })], []],
  ['known-capture-at-slot', [ongoing(8), failed, capture()], []],
  ['qualified-capture-received-late', [ongoing(4), ongoing(12), failed, capture({ tick: 7, receipt: 9 })], [
    { tick: 4, status: 'pending', attributes: [] },
  ]],
  ['simultaneous-safety-and-qualified-capture', [ongoing(8), failed, capture(), safety], []],
  ['local-safety-with-later-notice', [ongoing(4), failed, safety, capture({ communication: 'missing' })], [
    { tick: 4, status: 'pending', attributes: [] },
  ]],
];

const checks = [];
function check(name, actual, expected) {
  assert.deepEqual(actual, expected, name);
  checks.push(name);
}
const rows = cases.map(([id, input, expectation]) => {
  const output = replay(input);
  check(id, output.mission.map(({ tick, status, attributes }) => ({ tick, status, attributes })), expectation);
  return { id, input, output };
});
const find = id => rows.find(row => row.id === id).output;
for (const id of ['held-capture', 'disconnected-capture']) {
  const { captureClassifications, stop, outcome } = find(id);
  check(id + ': no capture stop', [captureClassifications, stop, outcome.terminal, outcome.captureTeams],
    [['hold'], null, cap, []]);
}
const captured = find('known-capture-at-slot');
check('classification feeds actual D020 stop', [captured.captureClassifications, captured.stop?.kind,
  captured.outcome.terminal, captured.outcome.captureTeams], [['eligible'], 'capture', 8, ['H1']]);
const denied = find('ineligible-capture');
check('known ineligibility produces no stop', [denied.captureClassifications, denied.stop, denied.outcome.terminal],
  [['invalid'], null, cap]);
const lateCapture = find('qualified-capture-received-late');
check('late capture keeps distinct capture and stop times',
  [lateCapture.stop?.tick, lateCapture.outcome.terminal, lateCapture.outcome.captureTeams], [9, 7, ['H1']]);
const simultaneous = find('simultaneous-safety-and-qualified-capture');
check('simultaneous safety supersedes a qualified capture',
  [simultaneous.captureClassifications, simultaneous.stop?.kind, simultaneous.outcome.score],
  [['eligible'], 'safety', null]);
const simultaneousInputs = cases.find(([id]) => id === 'simultaneous-safety-and-qualified-capture')[1];
const receivedBySlot = simultaneousInputs.filter(event => event.receipt <= 8);
check('a not-yet-received safety stop cannot change the mission stream at the slot',
  simultaneous.mission.filter(frame => frame.tick <= 8), replay(receivedBySlot).mission.filter(frame => frame.tick <= 8));
const cut = find('local-safety-with-later-notice');
check('local safety independent of capture reception', [cut.stop?.kind, cut.outcome.kind, cut.outcome.score,
  cut.localSafetyTicks, cut.safetyNotices.map(frame => [frame.tick, frame.main])],
['safety', 'exception', null, [8], [[9, null]]]);
const pending = replay([capture()], 9, 9);
check('stop precedes settlement', [pending.stop?.kind, pending.outcome.kind, pending.outcome.score], ['capture', 'pending', null]);
const onCap = replay([capture({ tick: cap, receipt: cap })]);
check('capture exactly at cap does not create stop', [onCap.captureClassifications, onCap.stop, onCap.outcome.terminal],
  [['invalid'], null, cap]);
const withPrivateInputs = replay([...cases[0][1],
  { ...trusted, kind: 'private-sub', receipt: 6, status: 'accepted', balance: 17 }]);
check('private input cannot affect the public stream', withPrivateInputs.mission, rows[0].output.mission);
check('the two hunters receive the same notice', rows[0].output.mission[0].recipients, ['H1', 'H2']);
check('replaying equal inputs produces exactly the same outputs', cases.map(([, input]) => replay(input)),
  rows.map(row => row.output));
console.log(JSON.stringify({ settings, checks, rows }, null, 2));
