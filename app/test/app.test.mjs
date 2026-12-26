import { test } from "node:test";
import assert from "node:assert/strict";
import { buildApp } from "../dist/app.js";

test("liveness is independent of database state", async (t) => {
  let calls = 0;
  const app = buildApp(async () => { calls++; return false; });
  t.after(() => app.close());
  const result = await app.inject("/health/live");
  assert.equal(result.statusCode, 200);
  assert.deepEqual(result.json(), { status: "ok" });
  assert.equal(calls, 0);
});

test("readiness rejects a missing schema and hides database errors, then recovers", async (t) => {
  const checks = [false, new Error("sensitive database details"), true];
  const app = buildApp(async () => {
    const current = checks.shift();
    if (current instanceof Error) throw current;
    return current;
  });
  t.after(() => app.close());
  for (const expected of [503, 503, 200]) {
    const result = await app.inject("/health/ready");
    assert.equal(result.statusCode, expected);
    assert.equal(result.headers["cache-control"], "no-store");
    assert.deepEqual(result.json(), { status: expected === 200 ? "ready" : "unavailable" });
  }
});
