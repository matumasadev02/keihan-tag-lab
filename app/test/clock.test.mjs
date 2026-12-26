import { createHash } from "node:crypto";
import { test } from "node:test";
import assert from "node:assert/strict";
import { schedule, generateVisit, replayClock } from "../dist/rail-clock.js";
import { railPlan, verifiedRail } from "../dist/rail.js";
import { roomView } from "../dist/lobby.js";

const wait = v => v.choices.find(c => c.kind === "wait") ?? v.choices[0];
const entry = (v, role, choice = wait(v)) => ({
  role, ownRevision: v.ownRevision, actionId: "a" + v.ownRevision, choiceId: choice.choiceId
});
function run(target) {
  const log = [], trace = new Map();
  for (const at of schedule) {
    const state = replayClock(log);
    const { runner, hunter } = state;
    assert.equal(runner.at, at);
    assert.equal(hunter.at, at);
    trace.set(at, state);
    if (at === 900) break;
    const choice = at === 174 && target ? runner.choices.find(c => c.stationId === target) : wait(runner);
    const other = at === 0 ? hunter.choices.find(c => c.kind === "walk") : wait(hunter);
    const a = entry(runner, "runner", choice);
    const b = entry(hunter, "hunter", other);
    const submitted = replayClock([...log, a]);
    assert.deepEqual(submitted.hunter, hunter);
    assert.deepEqual(submitted.runner.choices, []);
    assert.equal(submitted.runner.submitted, true);
    assert.deepEqual(replayClock([...log, b]).runner, runner);
    assert.equal(replayClock([...log, a, a]), null);
    log.push(...(runner.ownRevision % 2 ? [a, b] : [b, a]));
  }
  assert.equal(replayClock([...log, log[0]]), null);
  return trace;
}

test("public timetable and private choices give identical hunter views across all three routes", () => {
  const early = run("jr_tenma"), later = run("jr_sakuranomiya"), miss = run("jr_kyobashi");
  assert.equal(schedule.length, 56);
  for (const at of schedule) {
    assert.deepEqual(early.get(at).hunter, later.get(at).hunter);
    assert.deepEqual(early.get(at).hunter, miss.get(at).hunter);
    assert.ok(!("outcome" in early.get(at).hunter));
    if (at !== 600) assert.equal(early.get(at).notice(0), null);
  }
  assert.equal(early.get(334).runner.outcome, "success");
  assert.equal(later.get(334).runner.position.mode, "on-train");
  assert.equal(later.get(334).runner.outcome, null);
  assert.equal(later.get(454).runner.outcome, "success");
  assert.equal(later.get(454).runner.position.mode, "transfer");
  assert.equal(miss.get(570).runner.outcome, "failure");
  assert.equal(miss.get(594).runner.outcome, "failure");
  assert.equal(early.get(334).hunter.position.mode, "walking");
  assert.equal(early.get(360).hunter.position.mode, "transfer");
  assert.equal(early.get(493).hunter.position.mode, "station");
  for (const trace of [early, later, miss]) {
    assert.deepEqual(trace.get(600).notice(599), { status: trace === miss ? "failure" : "success" });
    assert.equal(trace.get(600).notice(), null);
    assert.equal(trace.get(600).notice(600), null);
    assert.equal(trace.get(900).runner.status, "ended");
  }
});

test("public generation requires two verified stops strictly before the deadline", () => {
  assert.equal(generateVisit(454), null);
  assert.deepEqual(generateVisit(570), {
    destinations: ["jr_sakuranomiya", "jr_tenma"], deadline: 570, publication: 600
  });
});

test("every legal itinerary reaches the cap off the train on the same clock", () => {
  let endings = 0;
  function visit(log) {
    const { runner, hunter } = replayClock(log);
    assert.equal(runner.at, hunter.at);
    if (runner.status === "ended") {
      assert.equal(runner.at, 900);
      assert.ok(["station", "transfer"].includes(runner.position.mode));
      assert.ok(runner.position.stationId);
      endings++;
      return;
    }
    for (const c of runner.choices) {
      visit([...log, entry(runner, "runner", c), entry(hunter, "hunter")]);
    }
  }
  visit([]);
  assert.equal(endings, 57);
});

test("wrong edition, mismatched round, invalid choice and stop prevent progress", () => {
  const room = { simulation: railPlan(3, true), journal_ok: true, guest_key: "b", host_key: "a",
    host_runs: true, rail_log: [], state_revision: "4", safety_stopped: false };
  assert.equal(roomView(room, "a").match.at, 0);
  assert.equal(verifiedRail({ ...room, state_revision: "6" }), null);
  assert.equal(verifiedRail({ ...room, simulation: { ...room.simulation, edition: "unknown" } }), null);
  assert.deepEqual(roomView({ ...room, safety_stopped: true, state_revision: "6" }, "b").match, { status: "stopped" });
  for (const [ownRevision, choiceId] of [[1, 0], [0, 33], [0, -1], [0, 1.5]]) {
    assert.equal(replayClock([{ role: "runner", ownRevision, choiceId }]), null);
  }
});

test("a missing private submission and then a stop supersede both seats' previous views", () => {
  const room = { simulation: railPlan(3, true), journal_ok: true, guest_key: "b", host_key: "a",
    host_runs: true, rail_log: [], state_revision: "4", safety_stopped: false };
  const pending = { seq: 0, ...entry(replayClock([]).runner, "runner") };
  const head = createHash("sha256").update(JSON.stringify([
    [pending.role, pending.ownRevision, pending.actionId, pending.choiceId]
  ])).digest("hex");
  const submitted = { ...room, simulation: { ...room.simulation, head }, rail_log: [pending] };
  const damaged = { ...submitted, rail_log: [] };
  const stopped = { ...damaged, state_revision: "6", safety_stopped: true };
  for (const key of ["a", "b"]) {
    const views = [room, submitted, damaged, stopped].map(r => roomView(r, key));
    assert.deepEqual(views.map(v => v.stateRevision), [4, key === "a" ? 5 : 4, 6, 7]);
    assert.deepEqual(views[2].match, { status: "unavailable" });
    assert.deepEqual(views[3].match, { status: "stopped" });
  }
});
