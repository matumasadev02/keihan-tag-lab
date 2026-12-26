// Disposable Compose project only. Cookies pass through the test shell, never the logs.
import assert from "node:assert/strict";
const base = "http://127.0.0.1:3100/api";
const signal = AbortSignal.timeout(30000);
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
    async expect(room) {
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
        assert.equal(frame, "event: state\ndata: " + JSON.stringify({ room }));
        return;
      }
    },
    close: () => reader.cancel()
  };
}
function command(room, kind, station) {
  const { ownRevision, choices } = room.rail;
  const { choiceId } = choices.find(c => c.kind === kind && (!station || c.stationId === station));
  return { plan: room.plan, inning: 1, actionId: "cmd-" + ownRevision, ownRevision, choiceId };
}
async function setup() {
  const a = await request("/rooms", "", {}, 201);
  const b = await request("/join", "", { code: a.room.invitation }, 201);
  const path = "/rooms/" + a.room.id;
  const { plan, inning } = b.room;
  const host = await get(a.cookie);
  const start = { plan, inning, stateRevision: host.stateRevision };
  await request(path + "/rail/start", a.cookie, start, 409);
  for (const cookie of [a.cookie, b.cookie]) {
    const { revision } = await get(cookie);
    await request(path + "/ready", cookie, { plan, inning, revision, ready: true });
  }
  await request(path + "/rail/start", a.cookie, start, 409);
  start.stateRevision = (await get(a.cookie)).stateRevision;
  await request(path + "/rail/start", b.cookie, start, 403);
  await request(path + "/rail/start", a.cookie, start);
  await request(path + "/simulation/start", a.cookie, start, 409);
  const [runner, hunter] = host.role === "runner" ? [a.cookie, b.cookie] : [b.cookie, a.cookie];
  const first = command(await get(runner), "wait");
  const moves = path + "/actions";
  await request(moves, "", first, 403);
  await request(moves, runner, { ...first, role: "hunter" }, 400);
  await request(moves, runner, { ...first, at: 174 }, 400);
  await request(moves, runner, { ...first, plan: a.room.plan }, 409);
  await request(moves, runner, { ...first, choiceId: 999 }, 409);
  const initial = await get(hunter);
  const peer = await listen(path, hunter);
  await peer.expect(initial);
  const own = await listen(path, runner);
  await own.expect(await get(runner));
  const [left, right] = await Promise.all([request(moves, runner, first), request(moves, runner, first)]);
  assert.deepEqual(left, right);
  assert.ok(left.accepted);
  await request(moves, runner, { ...first, choiceId: 0 }, 409);
  await request(moves, runner, { ...first, actionId: "stale" }, 409);
  for (const time of [33, 73, 133, 136, 174]) {
    const r = await get(runner);
    await own.expect(r);
    assert.equal(r.rail.at, time);
    assert.deepEqual(await get(hunter), initial);
    await request(moves, runner, time === 174 ? command(r, "board", "jr_sakuranomiya") : command(r, "wait"));
  }
  const aboard = await get(runner);
  await own.expect(aboard);
  assert.equal(aboard.rail.position.mode, "on-train");
  assert.deepEqual(await get(hunter), initial);
  // First event after the initial frame must be the hunter's own action.
  await request(moves, hunter, command(initial, "walk"));
  const walked = await get(hunter);
  assert.equal(walked.rail.position.stationId, "hk_osaka_umeda");
  assert.equal(walked.rail.at, 360);
  await peer.expect(walked);
  assert.deepEqual(await get(runner), aboard);
  await Promise.all([own.close(), peer.close()]);
  return { runner, hunter, first, path, aboard, walked, start, host: a.cookie };
}

async function stopInTransit() {
  const { runner, hunter, first, path, aboard, walked } = await setup();
  const pending = command(aboard, "advance");
  const moves = path + "/actions";
  const receipt = await request(moves, runner, first);
  const own = await listen(path, runner);
  const peer = await listen(path, hunter);
  await own.expect(aboard);
  await peer.expect(walked);
  await request(path + "/stop", hunter, { plan: walked.plan, inning: 1, team: walked.team });
  // This revision and choice were valid and unused immediately before stop.
  await request(moves, runner, pending, 409);
  await request(moves, hunter, command(walked, "wait"), 409);
  assert.deepEqual(await request(moves, runner, first), receipt);
  for (const [cookie, stream] of [[runner, own], [hunter, peer]]) {
    const room = await get(cookie);
    assert.equal(room.safetyStopped, true);
    assert.deepEqual(room.rail, { status: "stopped" });
    await stream.expect(room);
    await stream.close();
  }
  await request(path + "/leave", hunter, {});
}

const phase = process.argv[2];
if (phase === "before") {
  await stopInTransit();
  console.log(JSON.stringify(await setup()));
} else {
  const { runner, hunter, first, path, aboard, walked, start, host } = JSON.parse(process.env.RAIL_FIXTURE);
  const moves = path + "/actions";
  if (phase === "restore") {
    const { Pool } = await import("pg");
    const { roomColumns, roomView } = await import("./dist/lobby.js");
    const db = new Pool();
    const { rows: [saved] } = await db.query("SELECT " + roomColumns + " FROM lab.lobby WHERE id=$1", [aboard.id]);
    await db.end();
    for (const expected of [aboard, walked]) {
      const key = expected.team === "A" ? saved.host_key : saved.guest_key;
      assert.deepEqual(JSON.parse(JSON.stringify(roomView(saved, key))), expected);
    }
    console.log("Rail restore matches both private snapshots");
  } else if (phase === "after") {
    await request(path + "/rail/start", host, start);
    await request(moves, runner, first);
    assert.deepEqual(await get(runner), aboard);
    assert.deepEqual(await get(hunter), walked);
    const peer = await listen(path, hunter);
    await peer.expect(walked);
    await request(moves, runner, command(aboard, "advance"));
    const through = await get(runner);
    assert.equal(through.rail.at, 334);
    assert.equal(through.rail.position.mode, "on-train");
    await Promise.all([request(moves, runner, command(through, "advance")),
      request(moves, hunter, command(walked, "wait"))]);
    await peer.expect(await get(hunter));
    await peer.close();
    const final = await get(runner);
    assert.equal(final.rail.at, 454);
    assert.equal(final.rail.position.stationId, "jr_sakuranomiya");
    console.log("Rail HTTP, SSE privacy, retries, restart, concurrent actions and alighting OK");
  } else {
    assert.equal(phase, "damage");
    for (const c of [runner, hunter]) assert.deepEqual((await get(c)).rail, { status: "unavailable" });
    await request(moves, runner, first, 409);
    await request(path + "/rail/start", host, start, 409);
    await request(path + "/stop", hunter, { plan: walked.plan, inning: 1, team: walked.team });
    assert.deepEqual((await get(runner)).rail, { status: "stopped" });
    await request(path + "/leave", hunter, {});
    assert.equal(await get(runner), null);
    console.log("Damaged rail log blocked, safety stop and revocation OK");
  }
}
