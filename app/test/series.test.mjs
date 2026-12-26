import assert from "node:assert/strict";
import { test } from "node:test";
import { schedule } from "../dist/rail-clock.js";
import { compileSeries, replaySeries } from "../dist/mission-series.js";

const wait = v => v.choices.find(c => c.kind === "wait") ?? v.choices[0];
const check = v => v.choices.find(c => c.kind === "check-in");
const step = (v, role, choice = wait(v)) => ({ role, choiceId: choice.choiceId, ownRevision: v.ownRevision });
const statuses = state => state.runner.history.map(item => item.status);
function travel(until, confirm = false, plan, target = "jr_tenma") {
  const log = [];
  while (true) {
    const state = replaySeries(log, false, plan);
    const { runner: r, hunter: h } = state;
    if (r.at === until) return { state, log };
    assert.ok(r.at < until);
    const choice = r.at === 174 ? r.choices.find(c => c.stationId === target) : (confirm && check(r)) || wait(r);
    const a = step(r, "runner", choice), b = step(h, "hunter");
    assert.deepEqual(replaySeries([...log, a], false, plan).hunter, h);
    assert.deepEqual(replaySeries([...log, b], false, plan).runner, r);
    log.push(...(r.ownRevision % 2 ? [a, b] : [b, a]));
  }
}

test("one stranded prefix suppresses the entire second slot without shifting the third", () => {
  const [first, second, third] = compileSeries(360, [[360,393], [360,753], [180,900]]);
  assert.deepEqual(first.destinations, ["jr_shinosaka", "jr_tenma"]);
  assert.deepEqual(second.destinations, []);
  assert.equal(third.destinations.length, 11);
  assert.equal(third.start, 720);
  assert.equal(compileSeries(360, [[360,393], [360,753], [360,1080]]).length, 2);
  assert.deepEqual(compileSeries(360, [[334,360]])[0].destinations, []);
  for (const inputs of [[0, []], [360, [[393,393]]], [360, [[360,334]]], [360, [[359,360]]],
    [360, [[360,720],[360,720]]]]) assert.throws(() => compileSeries(...inputs), RangeError);
  for (const at of [360,393,720,753,900]) {
    const early = travel(at, true).state;
    const miss = travel(at, false, undefined, "jr_kyobashi").state;
    assert.deepEqual(early.hunter, miss.hunter);
    assert.ok(!("history" in early.hunter));
    assert.equal(early.hunter.mission?.id ?? null, at === 720 || at === 753 ? 3 : null);
    assert.equal(early.notice(), null);
    assert.equal(early.notice(at), null);
    for (const [state, status] of [[early, "success"], [miss, "failure"]]) {
      assert.deepEqual(state.notice(schedule[schedule.indexOf(at) - 1]), at === 393 ? { status } : null);
      assert.deepEqual(statuses(state).slice(0, 2), [status, "unissued"]);
    }
  }
});

test("only paired check-ins count, once, at a stationary tick strictly inside the slot", () => {
  const { state: { runner, hunter }, log } = travel(334);
  assert.equal(runner.position.mode, "transfer");
  const a = step(runner, "runner", check(runner)), b = step(hunter, "hunter");
  const pending = [...log, a];
  assert.deepEqual(statuses(replaySeries(pending)), ["active"]);
  assert.deepEqual(statuses(replaySeries(pending, true)), ["interrupted"]);
  assert.equal(replaySeries([...pending, a]), null);
  assert.equal(replaySeries([...log, { ...a, role: "hunter", choiceId: hunter.choices.length }]), null);
  assert.equal(replaySeries([...log, { ...a, ownRevision: 0 }]), null);
  const paired = replaySeries([...pending, b]);
  assert.deepEqual(statuses(paired), ["success"]);
  assert.equal(check(paired.runner), undefined);
  assert.deepEqual(paired.hunter.mission, hunter.mission);
  assert.deepEqual(statuses(travel(360).state), ["failure", "unissued"]);
  assert.equal(check(travel(720).state.runner), undefined);
  assert.equal(check(travel(722).state.runner).kind, "check-in");
  assert.deepEqual(statuses(travel(900, true).state), ["success", "unissued", "success"]);
  const end = travel(900);
  assert.deepEqual(statuses(end.state), ["failure", "unissued", "failure"]);
  assert.deepEqual(statuses(replaySeries(end.log, true)), ["failure", "unissued", "interrupted"]);
  assert.equal(replaySeries([...end.log, a]), null);
});

test("expiry precedes the new issue, safety precedes both and the old notice stays separate", () => {
  const plan = compileSeries(454, [[454,474], [446,900]]);
  const { state, log } = travel(454, false, plan);
  assert.deepEqual(statuses(state), ["failure", "active"]);
  assert.equal(state.hunter.mission.id, 2);
  assert.equal(check(state.runner), undefined);
  assert.deepEqual(statuses(replaySeries(log, true, plan)), ["interrupted"]);
  const live = travel(474, true, plan);
  assert.equal(live.state.hunter.mission.id, 2);
  assert.deepEqual(live.state.notice(454), { status: "success" });
  assert.equal(replaySeries(live.log, true, plan).notice(454), null);
  assert.equal(travel(493, true, plan).state.notice(454), null);
});
