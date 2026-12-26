import assert from "node:assert/strict";
import { test } from "node:test";
import { liveResult, replay, simulationView, submit } from "../dist/simulation.js";
import { roomView } from "../dist/lobby.js";

const empty = { version: 1, startRevision: 3, moves: [] };
const room = {
  journal_ok: true, id: "test", plan: "plan", host_key: "a", guest_key: "b", host_runs: true,
  host_ready: true, guest_ready: true, safety_stopped: false,
  host_revision: 2, guest_revision: 1, invitation: null, expires_at: new Date(0)
};
function view(log, key = "b") {
  return roomView({ ...room, state_revision: String(4 + replay(log).tick * 2), simulation: log }, key);
}
function play(path, first = "runner") {
  let log = empty;
  const history = [view(log)];
  const notices = [];
  for (const to of path) {
    const { positions, tick } = replay(log);
    const roles = first === "runner" ? ["runner", "hunter"] : ["hunter", "runner"];
    for (const role of roles) {
      const input = { actionId: String(tick), tick, from: positions[role], to: role === "runner" ? to : "S2" };
      const next = submit(log, role, input);
      assert.equal(next.advanced, role === roles[1]);
      assert.equal(submit(next.log, role, input).duplicate, true);
      if (!next.advanced) {
        const opponent = role === "runner" ? "b" : "a";
        assert.deepEqual(view(next.log, opponent), view(log, opponent));
      }
      log = JSON.parse(JSON.stringify(next.log));
      history.push(view(log));
      const result = liveResult(log, history.at(-2).simulation.tick);
      if (result) notices.push([replay(log).tick, result]);
    }
  }
  return { history, notices, log };
}

test("two private destinations with the same public history give the same hunter output", () => {
  for (const role of ["runner", "hunter"]) {
    const left = play(["S1", "S0", "S0", "S0", "S0", "S0"], role);
    const right = play(["S3", "S0", "S0", "S0", "S0", "S0"], role);
    assert.notDeepEqual(left.log, right.log);
    assert.deepEqual(left.history, right.history);
    assert.deepEqual(left.notices, [[4, { status: "success" }]]);
    assert.deepEqual(left.notices, right.notices);
    assert.equal(left.history.at(-1).simulation.status, "ended");
    assert.deepEqual(left.history.at(-1).simulation.observation,
      { zone: "north", observedAt: 4, publishedAt: 4 });
    assert.equal(liveResult(left.log, 3), null);
    assert.equal(submit(left.log, "runner", { tick: 6, actionId: "late", from: "S0", to: "S1" }), null);
  }
});

test("deadline is exclusive, result is live only, no replay on reconnect", () => {
  const early = play(["S0", "S1", "S1", "S1"]);
  const late = play(["S0", "S0", "S1", "S1"]);
  assert.deepEqual(early.history, late.history);
  assert.deepEqual(early.notices, [[4, { status: "success" }]]);
  assert.deepEqual(late.notices, [[4, { status: "failure" }]]);
  assert.equal(liveResult(late.log, undefined), null);
  assert.equal(liveResult(early.log, 4), null);
  assert.equal(view(late.log, "a").simulation.outcome, "failure");
  assert.equal(view(early.log, "a").simulation.outcome, "success");
});

test("invalid and incompatible persisted commands block simulation recovery", () => {
  const entry = { tick: 0, role: "hunter", actionId: "h", from: "S2", to: "S3" };
  for (const log of [{ ...empty, version: 2 }, { ...empty, moves: [entry, entry] },
    { ...empty, moves: [{ ...entry, tick: 1 }] }, { ...empty, moves: [{ ...entry, to: "S0" }] },
    { ...empty, moves: [{ ...entry, role: "runner" }] }, { ...empty, moves: [null] }]) {
    assert.equal(replay(log), null);
    assert.deepEqual(simulationView(log, "hunter", false), { status: "unavailable" });
    assert.equal(submit(log, "hunter", entry), null);
    assert.equal(liveResult(log, 2), null);
  }
});

test("a restored journal must match the shared room revision, including a stop", () => {
  const { log } = play(["S1", "S0", "S1", "S0"]);
  const saved = { ...room, simulation: log, state_revision: "12" };
  const truncated = { ...log, moves: log.moves.slice(0, -2) };
  assert.equal(roomView(saved, "b").simulation.tick, 4);
  assert.equal(roomView({ ...saved, simulation: truncated }, "b").simulation.status, "unavailable");
  const stopped = { ...saved, safety_stopped: true, state_revision: "14" };
  assert.equal(roomView(stopped, "a").simulation.tick, 4);
  assert.deepEqual(roomView({ ...stopped, simulation: truncated }, "a").simulation, { status: "stopped" });
});

test("a failed journal check hides pending data and blocks a valid-looking replacement", () => {
  const r = { ...room, state_revision: "4", journal_ok: false };
  for (const simulation of [null, empty, { ...empty, moves: [
    { role: "runner", actionId: "first", from: "S0", to: "S3", tick: 0 }
  ] }]) {
    for (const key of ["a", "b"]) {
      const snapshot = roomView({ ...r, simulation }, key);
      assert.deepEqual(snapshot.simulation, { status: "unavailable" });
      assert.equal(snapshot.stateRevision, 4);
      assert.equal("journal_ok" in snapshot, false);
    }
  }
});
