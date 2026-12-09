// O03: replay received prefixes when an inning may have ended before publication.
import assert from 'node:assert/strict';
import { publicFrame } from '../../../engine/adjudication/adjudicate.mjs';

const slots = [4, 8, 12];
const main = { id: 'm1', kind: 'example', condition: 'synthetic', deadline: 4 };
const inning = 'i1';
const hunters = ['H1', 'H2'];
const running = (through, receipt = through) => ({ kind: 'running-proof', inning, through, receipt });
const failed = { kind: 'main-result', inning, receipt: 5, target: main.id, status: 'failed' };
const end = (tick, receipt) => ({ kind: 'end', inning, tick, receipt });
const safety = { kind: 'safety-stop', inning, tick: 7, receipt: 9 };

function received(events, now) {
  return events.filter(event => event.inning === inning && event.receipt <= now);
}

function replay(events, cap, requireCurrentProof) {
  const mission = [];
  for (const slot of slots) {
    const prefix = received(events, slot);
    if (slot >= cap || prefix.some(event =>
      ['end', 'safety-stop'].includes(event.kind) && event.tick <= slot)) continue;
    // A prior report that play was still ongoing does not certify the current slot.
    const proof = prefix.some(event => event.kind === 'running-proof' && event.through <= event.receipt
      && (!requireCurrentProof || event.through === slot));
    if (!proof) continue;
    const statuses = new Set(prefix.filter(event => event.kind === 'main-result' && event.target === main.id).map(event => event.status));
    const status = statuses.size === 1 ? [...statuses][0] : 'pending';
    const frame = publicFrame({ tick: slot, publicMain: main, publicPhase: 'running' });
    mission.push({ recipients: hunters, frame: { ...frame, status } });
  }

  // These are shown separately: the upstream local stop and a notice at its receipt time.
  const stops = events.filter(event => event.inning === inning && event.kind === 'safety-stop');
  const localStops = stops.map(event => event.tick);
  const receivedSafety = stops.map(event =>
    publicFrame({ tick: event.receipt, publicMain: null, publicPhase: 'safety', safetyNotice: 'stop' }));
  return { mission, localStops, receivedSafety };
}

const baseline = [running(4), failed];
const fixtures = [
  { id: 'active-but-current-proof-delayed', events: [...baseline, running(12)],
    actualEnd: null, control: [4, 8, 12], candidate: [4, 12] },
  { id: 'ended-before-slot-record-received-later', events: [...baseline, end(7, 9)],
    actualEnd: 7, control: [4, 8], candidate: [4] },
  { id: 'confirmed-end-at-slot', events: [...baseline, running(8), end(8, 8)],
    actualEnd: 8, control: [4], candidate: [4] },
  { id: 'cap-at-slot', events: [...baseline, running(8)], cap: 8,
    actualEnd: 8, control: [4], candidate: [4] },
  { id: 'verified-ongoing-result-pending', events: [running(4), running(8), running(12)],
    actualEnd: null, control: [4, 8, 12], candidate: [4, 8, 12] },
  { id: 'proof-for-prior-inning', events: [...baseline, { ...running(8), inning: 'i0' }],
    actualEnd: null, control: [4, 8, 12], candidate: [4] },
  { id: 'future-proof-is-ineligible', events: [...baseline, running(12, 8)],
    actualEnd: null, control: [4, 8, 12], candidate: [4] },
  { id: 'local-safety-stop-with-delayed-reception', events: [...baseline, safety],
    actualEnd: 7, control: [4, 8], candidate: [4] },
];

const ticks = events => events.mission.map(event => event.frame.tick);
const checks = [];
function equal(name, actual, expected) {
  assert.deepStrictEqual(actual, expected, name);
  checks.push(name);
}

const rows = fixtures.map(({ id, events, cap = 16, actualEnd, control, candidate }) => {
  const lastKnown = replay(events, cap, false);
  const currentProof = replay(events, cap, true);
  equal(`${id}: prior-proof control`, ticks(lastKnown), control);
  equal(`${id}: current-proof candidate`, ticks(currentProof), candidate);
  equal(`${id}: cutoff overrun`, ticks(currentProof).filter(t => actualEnd !== null && t >= actualEnd), []);
  return { id, input: { events, cap }, actualEnd, expected: { control, candidate }, lastKnown, currentProof };
});
equal('late-end and ongoing have the same prefix', received(fixtures[0].events, 8), received(fixtures[1].events, 8));
equal('verified ongoing with unknown result emits pending',
  rows[4].currentProof.mission.map(event => event.frame.status), ['pending', 'pending', 'pending']);
equal('safety does not wait for the next publication slot',
  [rows[7].currentProof.localStops, rows[7].currentProof.receivedSafety.map(event => event.tick)], [[7], [9]]);
equal('no result payload on the safety channel', rows[7].currentProof.receivedSafety[0].main, null);
equal('the two hunters receive the same fixed result',
  rows[0].currentProof.mission.at(-1), {
    recipients: ['H1', 'H2'], frame: { tick: 12, publicPhase: 'running',
      main: { id: 'm1', kind: 'example', condition: 'synthetic', deadline: 4 },
      safetyNotice: null, status: 'failed' },
  });
equal('other main result is excluded from this mission',
  replay([running(4), { ...failed, target: 'm0', receipt: 4 }], 16, true).mission[0].frame.status, 'pending');
console.log(JSON.stringify({ settings: { inning, slots }, checks, rows }, null, 2));
