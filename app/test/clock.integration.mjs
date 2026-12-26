// Disposable Compose project only. Cookies pass through the test shell, never the logs.
import assert from "node:assert/strict";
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
  const choice = at === 174 && room.role === "runner" ? choices.find(c => c.stationId === "jr_sakuranomiya")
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
  await request(path + "/match/start", b.cookie, start, 403);
  await request(path + "/match/start", a.cookie, start);
  await request(path + "/rail/start", a.cookie, start, 409);
  const [runner, hunter] = host.role === "runner" ? [a.cookie, b.cookie] : [b.cookie, a.cookie];
  const moves = path + "/match/actions";
  const first = command(await get(runner));
  await request(path + "/actions", runner, first, 409);
  await request(moves, runner, { ...first, at: 174 }, 400);
  await request(moves, runner, { ...first, role: "hunter" }, 400);
  let r = await get(runner), h = await get(hunter);
  while (r.match.at < 234) {
    await Promise.all([request(moves, runner, command(r)), request(moves, hunter, command(h))]);
    r = await get(runner);
    h = await get(hunter);
    assert.equal(r.match.at, h.match.at);
  }
  assert.equal(r.match.position.mode, "on-train");
  assert.equal(h.match.position.mode, "walking");
  const pending = command(r);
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
  const { runner, hunter, path, own, other, pending } = JSON.parse(process.env.CLOCK_FIXTURE);
  const moves = path + "/match/actions";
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
    while (r.match.at < 600) {
      if (!r.match.submitted) await request(moves, runner, command(r));
      assert.deepEqual(await get(hunter), h);
      await request(moves, hunter, command(h));
      r = await get(runner);
      h = await get(hunter);
      assert.equal(r.match.at, h.match.at);
      assert.equal(r.stateRevision, h.stateRevision);
      assert.equal(r.match.outcome, r.match.at >= 454 ? "success" : null);
      assert.doesNotMatch(JSON.stringify(h), /outcome|achievedAt|actionId|rail_log|tripId|step-/);
      await peer.expect(h);
    }
    assert.equal(r.match.at, 600);
    await peer.expect(null, true);
    await peer.close();
    peer = await listen(path, hunter);
    await peer.expect(h);
    await request(moves, runner, command(r));
    await request(moves, hunter, command(h));
    // No replay of the previous result on a new connection.
    const now = await get(hunter);
    await peer.expect(now);
    const next = command(await get(runner));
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
