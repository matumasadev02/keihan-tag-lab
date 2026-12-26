// Disposable Compose project only. Cookies pass through the test shell, never the logs.
import assert from "node:assert/strict";
const series = process.argv[3] === "series";
const mode = series ? "/series" : "/match";
const base = "http://127.0.0.1:3100/api";
const signal = AbortSignal.timeout(60000);
async function request(path, cookie, body, status = 200) {
  const res = await fetch(base + path, {
    signal, method: body ? "POST" : "GET",
    headers: { Cookie: cookie, "Content-Type": "application/json", "X-Lab-Request": "1" },
    body: JSON.stringify(body)
  });
  assert.equal(res.status, status, path);
  return { ...await res.json(), cookie: res.headers.get("set-cookie")?.split(";")[0] };
}
const get = async cookie => (await request("/session", cookie)).room;
async function listen(path, cookie) {
  const res = await fetch(base + path + "/events", { signal, headers: { Cookie: cookie } });
  assert.equal(res.status, 200);
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  return {
    async expect(room, result = false) {
      for (;;) {
        const end = buffer.indexOf("\n\n");
        if (end < 0) {
          const part = await reader.read();
          assert.ok(!part.done);
          buffer += part.value;
          continue;
        }
        const frame = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        if (frame.startsWith(":")) continue;
        if (result) assert.equal(frame, "event: result\ndata: " + JSON.stringify({ status: "success" }));
        else assert.equal(frame, "event: state\ndata: " + JSON.stringify({ room }));
        return;
      }
    },
    close: () => reader.cancel()
  };
}

function command(room) {
  const { ownRevision, at, choices } = room.match;
  const choice = series && room.role === "runner" && choices.some(c => c.kind === "check-in")
    ? choices.find(c => c.kind === "check-in")
    : at === 174 && room.role === "runner" ? choices.find(c => c.stationId === (series ? "jr_tenma" : "jr_sakuranomiya"))
    : at === 0 && room.role === "hunter" ? choices.find(c => c.kind === "walk")
    : choices.find(c => c.kind === "wait") ?? choices[0];
  return { plan: room.plan, inning: 1, actionId: "step-" + ownRevision, ownRevision, choiceId: choice.choiceId };
}

async function setup() {
  const a = await request("/rooms", "", {}, 201);
  const b = await request("/join", "", { code: a.room.invitation }, 201);
  const path = "/rooms/" + a.room.id;
  const { plan, inning } = b.room;
  for (const cookie of [a.cookie, b.cookie]) {
    const { revision } = await get(cookie);
    await request(path + "/ready", cookie, { plan, inning, revision, ready: true });
  }
  const host = await get(a.cookie);
  const start = { plan, inning, stateRevision: host.stateRevision };
  await request(path + mode + "/start", b.cookie, start, 403);
  await request(path + mode + "/start", a.cookie, start);
  await request(path + "/rail/start", a.cookie, start, 409);
  const [runner, hunter] = host.role === "runner" ? [a.cookie, b.cookie] : [b.cookie, a.cookie];
  const moves = path + mode + "/actions";
  const first = command(await get(runner));
  await request(path + "/actions", runner, first, 409);
  await request(path + (series ? "/match/actions" : "/series/actions"), runner, first, 409);
  await request(moves, runner, { ...first, at: 174 }, 400);
  await request(moves, runner, { ...first, role: "hunter" }, 400);
  let r = await get(runner), h = await get(hunter);
  while (r.match.at < (series ? 334 : 234)) {
    await Promise.all([request(moves, runner, command(r)), request(moves, hunter, command(h))]);
    r = await get(runner);
    h = await get(hunter);
    assert.equal(r.match.at, h.match.at);
  }
  assert.equal(r.match.position.mode, series ? "transfer" : "on-train");
  assert.equal(h.match.position.mode, "walking");
  const pending = command(r);
  if (series) {
    assert.equal(r.match.choices[pending.choiceId].kind, "check-in");
    await request(moves, hunter, { ...command(h), choiceId: h.match.choices.length }, 409);
  }
  await Promise.all([request(moves, runner, pending), request(moves, runner, pending)]);
  const own = await get(runner);
  assert.ok(own.match.submitted);
  assert.deepEqual(own.match.choices, []);
  assert.deepEqual(await get(hunter), h);
  return { runner, hunter, path, own, other: h, pending };
}

const phase = process.argv[2];
if (phase === "before") {
  console.log(JSON.stringify(await setup()));
} else {
  const { runner, hunter, path, own, other, pending } = JSON.parse(series ? process.env.SERIES_FIXTURE : process.env.CLOCK_FIXTURE);
  const moves = path + mode + "/actions";
  if (phase === "restore") {
    const { Pool } = await import("pg");
    const { roomColumns, roomView } = await import("./dist/lobby.js");
    const db = new Pool();
    const { rows: [saved] } = await db.query("SELECT " + roomColumns + " FROM lab.lobby WHERE id=$1", [own.id]);
    await db.end();
    for (const expected of [own, other]) {
      const key = expected.team === "A" ? saved.host_key : saved.guest_key;
      assert.deepEqual(JSON.parse(JSON.stringify(roomView(saved, key))), expected);
    }
    console.log("Shared clock and private submission restored");
  } else {
    assert.equal(phase, "after");
    assert.deepEqual(await get(runner), own);
    assert.deepEqual(await get(hunter), other);
    await request(moves, runner, pending);
    await request(moves, runner, { ...pending, choiceId: pending.choiceId + 1 }, 409);
    let peer = await listen(path, hunter);
    await peer.expect(other);
    let r = own, h = other;
    if (series) assert.deepEqual(own.match.history, [{ id: 1, status: "active" }]);
    const publication = series ? 393 : 600;
    while (r.match.at < publication) {
      if (!r.match.submitted) await request(moves, runner, command(r));
      assert.deepEqual(await get(hunter), h);
      await request(moves, hunter, command(h));
      r = await get(runner);
      h = await get(hunter);
      assert.equal(r.match.at, h.match.at);
      assert.equal(r.stateRevision, h.stateRevision);
      if (series) assert.equal(r.match.history[0].status, "success");
      else assert.equal(r.match.outcome, r.match.at >= 454 ? "success" : null);
      assert.doesNotMatch(JSON.stringify(h), /history|check-in|outcome|achievedAt|actionId|rail_log|tripId|step-/);
      await peer.expect(h);
    }
    assert.equal(r.match.at, publication);
    await peer.expect(null, true);
    await peer.close();
    peer = await listen(path, hunter);
    await peer.expect(h);
    await request(moves, runner, command(r));
    await request(moves, hunter, command(h));
    // No replay of the previous result on a new connection.
    const now = await get(hunter);
    await peer.expect(now);
    if (series) {
      r = await get(runner);
      h = now;
      while (r.match.at < 900) {
        // Order the receipts so even a private intermediate frame is predictable.
        if (h.match.ownRevision % 2) {
          await request(moves, hunter, command(h));
          const submitted = await get(hunter);
          assert.equal(submitted.match.submitted, true);
          assert.deepEqual(await get(runner), r);
          await peer.expect(submitted);
          await request(moves, runner, command(r));
        } else {
          await request(moves, runner, command(r));
          assert.deepEqual(await get(hunter), h);
          await request(moves, hunter, command(h));
        }
        r = await get(runner);
        h = await get(hunter);
        await peer.expect(h);
        assert.equal(h.match.at, r.match.at);
        assert.equal(h.match.mission?.id ?? null, h.match.at >= 720 && h.match.at < 900 ? 3 : null);
        assert.ok(!("history" in h.match));
      }
      assert.deepEqual(r.match.history.map(m => m.status), ["success", "unissued", "success"]);
      assert.equal(h.match.status, "ended");
      assert.deepEqual(r.match.choices, []);
      await request(moves, runner, { ...pending, actionId: "new", ownRevision: r.match.ownRevision, choiceId: 0 }, 409);
    }
    const next = series ? { ...pending, actionId: "stale" } : command(await get(runner));
    await request(path + "/stop", hunter, { plan: h.plan, inning: 1, team: h.team });
    await request(moves, runner, next, 409);
    await request(moves, runner, pending);
    await peer.expect(await get(hunter));
    await peer.close();
    assert.deepEqual((await get(runner)).match, { status: "stopped" });
    await request(path + "/leave", hunter, {});
    console.log("Shared clock, no private updates, one live notice, reconnect and stop OK");
  }
}
