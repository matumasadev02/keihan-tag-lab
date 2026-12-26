// Optional exhaustive comparison of movement paths after compiling the API.
import assert from "node:assert/strict";
import { replayClock, schedule } from "../dist/rail-clock.js";
import { replaySeries } from "../dist/mission-series.js";

const routes = [];
function enumerate(log, ids) {
  const { runner } = replayClock(log);
  if (runner.status === "ended") routes.push(ids);
  for (const { choiceId } of runner.choices) {
    const next = ["runner", "hunter"].map(role => ({ role, choiceId, ownRevision: ids.length }));
    enumerate([...log, ...next], [...ids, choiceId]);
  }
}
enumerate([], []);
assert.equal(routes.length, 57);

const runners = new Map(), hunters = new Map(), prefixes = new Set(), possible = new Set();
let comparisons = 0, success = 0;
function compare(cache, key, view) {
  const snapshot = JSON.stringify(view);
  if (cache.has(key)) assert.equal(snapshot, cache.get(key));
  else cache.set(key, snapshot);
}
for (const [i, a] of routes.entries()) {
  const prefix = a.slice(0, schedule.indexOf(720)).join(",");
  prefixes.add(prefix);
  for (const [j, b] of routes.entries()) {
    const log = [];
    for (const [t, at] of schedule.entries()) {
      const state = replaySeries(log);
      const { runner, hunter } = state;
      assert.equal(runner.at, at);
      assert.equal(hunter.at, at);
      compare(runners, i + "/" + t, runner);
      compare(hunters, j + "/" + t, hunter);
      comparisons++;
      const notice = state.notice(schedule[t - 1]);
      if (at === 393) {
        assert.deepEqual(notice, { status: runner.history[0].status });
        if (notice.status === "success") success++;
      } else assert.equal(notice, null);
      if (at === 900) {
        if (runner.history[2].status === "success") possible.add(prefix);
        break;
      }
      // Check in whenever that action preserves the enumerated movement.
      const check = runner.choices.find(c => c.kind === "check-in");
      const hold = ["wait", "continue"].includes(runner.choices[a[t]].kind);
      const first = { role: "runner", choiceId: check && hold ? check.choiceId : a[t], ownRevision: t };
      const second = { role: "hunter", choiceId: b[t], ownRevision: t };
      log.push(...((i + j + t) % 2 ? [first, second] : [second, first]));
    }
  }
}
assert.deepEqual(possible, prefixes);
assert.ok(success > 0 && success < routes.length ** 2);
console.log({ routes: routes.length, pairs: routes.length ** 2, comparisons, success, prefixes: prefixes.size });
