import assert from "node:assert/strict";
import { test } from "node:test";
import { edition, limit, replayRail } from "../../engine/routing/rail-replay.mjs";
import { railPlan, verifiedRail } from "../dist/rail.js";
import { roomView, verifiedJournal } from "../dist/lobby.js";

function journey() {
  const ids = [];
  const read = () => replayRail(edition, ids);
  const choose = (kind, destination) => {
    const choice = read().choices.find(c => c.kind === kind && (!destination || c.stationId === destination));
    assert.ok(choice);
    ids.push(choice.choiceId);
    return read();
  };
  return { ids, read, choose };
}

test("rail journeys preserve boarding, intermediate stops, alighting and transfer buffers", () => {
  for (const destination of ["jr_tenma", "jr_sakuranomiya"]) {
    const { choose, read, ids } = journey();
    for (const at of [33, 73, 133, 136, 174]) assert.equal(choose("wait").at, at);
    const aboard = choose("board", destination);
    assert.equal(aboard.position.mode, "on-train");
    assert.equal(aboard.at, 174);
    assert.deepEqual(read(), aboard);
    assert.equal(replayRail(edition, [...ids, 1]), null);
    const first = choose("advance");
    assert.equal(first.at, 334);
    if (destination === "jr_sakuranomiya") {
      assert.equal(first.position.mode, "on-train");
      assert.equal(first.position.stationId, undefined);
      assert.equal(choose("advance").at, 454);
    }
    assert.equal(read().position.stationId, destination);
    assert.ok(read().choices.every(c => c.kind !== "board"));
  }
});

test("walk and wait use the timetable, and no choices survive the cap", () => {
  const { choose, read, ids } = journey();
  const arrived = choose("walk", "hk_osaka_umeda");
  assert.equal(arrived.at, 360);
  while (read().at < 480) {
    assert.ok(read().choices.every(c => c.kind !== "board"));
    choose("wait");
  }
  while (read().status === "running") choose("wait");
  assert.equal(read().at, 900);
  assert.deepEqual(read().choices, []);
  assert.equal(replayRail(edition, [...ids, 0]), null);
});

test("wrong editions, unknown choices and inconsistent history are rejected", () => {
  for (const ids of [[-1], [2], ["0"], [0.1], Array(limit + 1).fill(0)]) {
    assert.equal(replayRail(edition, ids), null);
  }
  const room = {
    simulation: railPlan(3), state_revision: "4", host_key: "a", guest_key: "b",
    host_runs: true, journal_ok: true, safety_stopped: false, rail_log: []
  };
  assert.ok(verifiedRail(room));
  assert.equal(verifiedJournal(room), null);
  for (const patch of [
    { simulation: { ...room.simulation, edition: "future" } },
    { state_revision: "5" }, { journal_ok: false },
    { rail_log: [{ seq: 0, role: "runner", ownRevision: 0, actionId: "fake", choiceId: 0 }] }
  ]) {
    const invalid = { ...room, ...patch };
    assert.equal(verifiedRail(invalid), null);
    assert.deepEqual(roomView(invalid, "a").rail, { status: "unavailable" });
    assert.deepEqual(roomView({ ...invalid, safety_stopped: true }, "b").rail, { status: "stopped" });
  }
});

test("every journey from this origin ends off the train at the cap", () => {
  let prefixes = 0;
  let endings = 0;
  const stations = new Set();
  function visit(ids) {
    assert.ok(++prefixes <= 339);
    const state = replayRail(edition, ids);
    assert.ok(state && state.at <= 900);
    if (state.position.mode === "station") stations.add(state.position.stationId);
    if (!state.choices.length) {
      assert.equal(state.status, "ended");
      assert.equal(state.at, 900);
      assert.equal(state.position.mode, "station");
      endings++;
    }
    for (const choice of state.choices) visit([...ids, choice.choiceId]);
  }
  visit([]);
  assert.deepEqual([prefixes, endings, stations.size], [339, 57, 11]);
});
