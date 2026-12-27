// Only the disposable, loopback-only stage-test.sh project. No UI or real locations.
import assert from "node:assert/strict";
import { isDeepStrictEqual } from "node:util";
assert.match(process.env.LAB_STAGE_PROJECT ?? "", /^keihan-stage-[a-f0-9]{20}$/);
const origin = "https://localhost:8443";
const signal = AbortSignal.timeout(60000);

// Never print the captured frames, credentials or private moves on failure.
function same(actual, expected, context) {
  assert.ok(isDeepStrictEqual(actual, expected), context);
}

function parse(text) {
  try { return JSON.parse(text); }
  catch { assert.fail("invalid JSON response"); }
}

async function request(path, cookie, body, status = 200, source = origin) {
  const res = await fetch(origin + "/api" + path, {
    method: body ? "POST" : "GET", signal, redirect: "error",
    headers: { Origin: source, Cookie: cookie, "Content-Type": "application/json", "X-Lab-Request": "1" },
    body: JSON.stringify(body)
  });
  assert.equal(res.status, status);
  const set = res.headers.get("set-cookie");
  if (status === 201) assert.ok(set?.includes("HttpOnly; SameSite=Strict; Path=/; Secure"));
  const data = parse(await res.text());
  if (status === 403 || status === 409) {
    same(data, { error: status === 403 ? "denied" : "unavailable" }, "error body");
  }
  return { data, cookie: set?.split(";")[0] };
}

async function listen(path, cookie, status = 200) {
  const res = await fetch(origin + "/api" + path + "/events", {
    signal, redirect: "error", headers: { Cookie: cookie, "Last-Event-ID": "1" }
  });
  assert.equal(res.status, status);
  if (status === 403) return same(parse(await res.text()), { error: "denied" }, "expired stream");
  assert.match(res.headers.get("content-type"), /^text\/event-stream/);
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  async function next(event) {
    for (;;) {
      const end = buffer.indexOf("\n\n");
      if (end < 0) {
        const chunk = await reader.read();
        assert.ok(!chunk.done, "unexpected SSE close");
        buffer += chunk.value;
        continue;
      }
      const frame = buffer.slice(0, end);
      buffer = buffer.slice(end + 2);
      if (frame === ": keepalive") continue;
      const prefix = "event: " + event + "\ndata: ";
      assert.ok(frame.startsWith(prefix), "expected SSE " + event);
      return parse(frame.slice(prefix.length));
    }
  }
  async function closed() {
    same(await next("closed"), {}, "closed");
    assert.ok(!buffer && (await reader.read()).done, "data after revocation");
  }
  return { next, closed, disconnect: () => reader.cancel() };
}

async function start() {
  const host = await request("/rooms", "", {}, 201);
  const path = "/rooms/" + host.data.room.id;
  for (const route of ["/series/start", "/series/actions"]) {
    await request(path + route, host.cookie, {}, 404);
  }
  const lobby = await listen(path, host.cookie);
  same(await lobby.next("state"), host.data, "unpaired host");
  assert.equal(host.data.room.paired, false);
  const guest = await request("/join", "", { code: host.data.room.invitation }, 201);
  const paired = (await lobby.next("state")).room;
  assert.ok(paired.paired && !paired.invitation);
  await lobby.disconnect();
  const { plan, inning } = paired;
  const seats = {};
  for (const [cookie, room] of [[host.cookie, paired], [guest.cookie, guest.data.room]]) {
    await request(path + "/ready", cookie, { plan, inning, revision: room.revision, ready: true });
    seats[room.role] = { cookie, room };
  }
  await request(path + "/simulation/start", host.cookie, { plan, inning, stateRevision: paired.stateRevision + 2 });
  return { path, plan, inning, ...seats };
}

// Use only pre-game membership data. Specify the entire permitted payload,
// including the revisions and the absence of any result in a hunter snapshot.
function expected(seat, tick, station, outcome, { submitted = false, stopped = false } = {}) {
  const published = tick < 2 ? null : Math.min(4, tick - tick % 2);
  return { room: {
    ...seat.room, revision: seat.room.revision + 1,
    stateRevision: 4 + 2 * tick + Number(submitted) + 2 * Number(stopped),
    safetyStopped: stopped, ready: !stopped, otherReady: !stopped,
    simulation: {
      tick, cap: 6, station, submitted, status: stopped ? "stopped" : tick === 6 ? "ended" : "running",
      mission: { destinations: ["S1", "S3"], deadline: 3, publication: 4 },
      ...(seat.room.role === "runner" ? { outcome } : {
        observation: published && { observedAt: published, publishedAt: published, zone: "north" }
      })
    }
  } };
}

async function check(seat, stream, snapshot) {
  const context = seat.room.role + " tick " + snapshot.room.simulation.tick;
  same((await request("/session", seat.cookie)).data, snapshot, "HTTPS " + context);
  if (stream) {
    const data = await stream.next("state");
    same(data, snapshot, "SSE " + context);
    if (seat.room.role === "hunter" && snapshot.room.simulation.tick === 1) {
      // Positive control on a copy only. An extra nested destination must fail.
      const extra = structuredClone(data);
      extra.room.simulation.mission.target = "S1";
      assert.throws(() => same(extra, snapshot, "private target"), /private target/);
    }
  }
}

async function play(destination, missResult) {
  const { path, plan, inning, runner, hunter } = await start();
  const moves = path + "/simulation/moves";
  const left = await listen(path, runner.cookie);
  let right = await listen(path, hunter.cookie);
  const result = destination === "S0" ? "failure" : "success";
  let station = "S0";
  for (let tick = 0; tick <= 6; tick++) {
    const outcome = tick >= 3 || (tick > 0 && result === "success") ? result : null;
    await check(runner, left, expected(runner, tick, station, outcome));
    // Reconnect after the publication boundary in the missed-result case.
    right ??= await listen(path, hunter.cookie);
    const visible = expected(hunter, tick, "S2");
    await check(hunter, right, visible);
    if (tick === 4 && !missResult) {
      same(await right.next("result"), { status: result }, "live result at 4");
    }
    if (tick === 6) break;
    const move = { plan, inning, tick, actionId: "private-" + tick, from: station, to: tick ? "S0" : destination };
    await request(moves, runner.cookie, move);
    await check(runner, left, expected(runner, tick, station, outcome, { submitted: true }));
    await check(hunter, null, visible);
    if (tick === 3 && missResult) {
      await right.disconnect();
      right = null;
    }
    const wait = { plan, inning, tick, actionId: "wait-" + tick, from: "S2", to: "S2" };
    const receipt = { accepted: true, tick, actionId: wait.actionId };
    same((await request(moves, hunter.cookie, wait)).data, receipt, "move receipt");
    same((await request(moves, hunter.cookie, wait)).data, receipt, "duplicate receipt");
    await request(moves, hunter.cookie, { ...wait, to: "S1" }, 409);
    station = move.to;
  }
  // Require a subsequent event on both streams to detect extra result frames.
  await request(path + "/leave", runner.cookie, {});
  await Promise.all([left.closed(), right.closed()]);
  await listen(path, hunter.cookie, 403);
  await request(path + "/stop", hunter.cookie, { plan, inning, team: hunter.room.team }, 403);
}

async function stopOnReturn() {
  const { path, plan, inning, runner, hunter } = await start();
  const left = await listen(path, runner.cookie);
  let right = await listen(path, hunter.cookie);
  const initial = expected(hunter, 0, "S2");
  await check(runner, left, expected(runner, 0, "S0", null));
  await check(hunter, right, initial);
  await right.disconnect();
  const stop = { plan, inning, team: hunter.room.team };
  const moves = path + "/simulation/moves";
  await request(moves, runner.cookie, { plan, inning, tick: 0, actionId: "first", from: "S0", to: "S1" });
  const pending = expected(runner, 0, "S0", null, { submitted: true });
  await check(runner, left, pending);
  right = await listen(path, hunter.cookie);
  await check(hunter, right, initial);
  await request(path + "/stop", hunter.cookie, { ...stop, team: runner.room.team }, 403);
  await check(hunter, null, initial);
  await check(runner, null, pending);
  await request(path + "/stop", hunter.cookie, stop); // Discard the acknowledgement.
  const stopped = expected(hunter, 0, "S2", undefined, { stopped: true });
  const otherStopped = expected(runner, 0, "S0", null, { stopped: true });
  await check(hunter, right, stopped);
  await check(runner, left, otherStopped);
  same((await request(path + "/stop", hunter.cookie, stop)).data, stopped, "stop retry");
  await check(hunter, null, stopped);
  await check(runner, null, otherStopped);
  await request(moves, hunter.cookie, { plan, inning, tick: 0, actionId: "late", from: "S2", to: "S2" }, 409);
  await right.disconnect();
  right = await listen(path, hunter.cookie);
  await check(hunter, right, stopped);
  await Promise.all([left.disconnect(), right.disconnect()]);
  // Keep this single stopped room with one private move for the restore checks.
}

await request("/rooms", "", {}, 403, "http://localhost:8443");
for (const destination of ["S1", "S3", "S0"]) {
  await play(destination, false);
  await play(destination, true);
}
console.log("TLS: 6 innings, both views, private choices, live and missed results, revocation OK");
await stopOnReturn();
console.log("TLS: reconnect, stop retry, late move rejection and stopped journal OK");
