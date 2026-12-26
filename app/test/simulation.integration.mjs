// Run inside the disposable Compose project. Only the shell sees the initial fixtures.
import assert from "node:assert/strict";
const base = "http://127.0.0.1:3100/api";
const signal = AbortSignal.timeout(30000);
async function request(path, cookie, data, expected = 200) {
  const res = await fetch(base + path, {
    signal, method: data ? "POST" : "GET",
    headers: { Cookie: cookie ?? "", "Content-Type": "application/json", "X-Lab-Request": "1" },
    body: data && JSON.stringify(data)
  });
  assert.equal(res.status, expected, path);
  return { ...await res.json(), cookie: res.headers.get("set-cookie")?.split(";")[0] };
}
const get = async cookie => (await request("/session", cookie)).room;
const prepare = async (cookie, ready) => {
  const { id, plan, inning, revision } = await get(cookie);
  return request("/rooms/" + id + "/ready", cookie, { plan, inning, revision, ready });
};
const move = (room, to, actionId) => ({
  plan: room.plan, inning: 1, tick: room.simulation.tick, from: room.simulation.station, to, actionId
});

async function setup() {
  const a = await request("/rooms", "", {}, 201);
  const b = await request("/join", "", { code: a.room.invitation }, 201);
  const path = "/rooms/" + a.room.id;
  const startPath = path + "/simulation/start";
  const moves = path + "/simulation/moves";
  const start = { plan: b.room.plan, inning: 1, stateRevision: b.room.stateRevision };
  await request(startPath, a.cookie, start, 409);
  await Promise.all([prepare(a.cookie, true), prepare(b.cookie, true)]);
  start.stateRevision = (await get(a.cookie)).stateRevision;
  await prepare(b.cookie, false);
  await prepare(b.cookie, true);
  await request(startPath, a.cookie, start, 409);
  start.stateRevision = (await get(a.cookie)).stateRevision;
  await request(startPath, b.cookie, start, 403);
  await Promise.all([request(startPath, a.cookie, start), request(startPath, a.cookie, start)]);
  const host = await get(a.cookie);
  assert.equal(host.simulation.tick, 0);
  await request(path + "/ready", a.cookie, {
    plan: host.plan, inning: 1, revision: host.revision, ready: false
  }, 409);
  const [runner, hunter] = host.role === "runner" ? [a.cookie, b.cookie] : [b.cookie, a.cookie];
  const initial = await get(hunter);
  const first = move(await get(runner), "S1", "first");
  await request(moves, runner, { ...first, role: "hunter" }, 400);
  await request(moves, runner, { ...first, inning: 2 }, 400);
  await request(moves, runner, { ...first, plan: a.room.plan }, 409);
  await request(moves, hunter, first, 409);
  await request(moves, runner, { ...first, to: "S2" }, 409);
  await request(moves, runner, { ...first, tick: 1 }, 409);
  const [one, two] = await Promise.all([request(moves, runner, first), request(moves, runner, first)]);
  assert.deepEqual(one, two);
  assert.ok(one.accepted);
  await request(moves, runner, { ...first, to: "S3" }, 409);
  await request(moves, runner, { ...first, actionId: "second" }, 409);
  assert.deepEqual(await get(hunter), initial);
  assert.ok((await get(runner)).simulation.submitted);
  return { path, runner, hunter, first, start, host: a.cookie };
}

async function listen({ path, hunter }) {
  const response = await fetch(base + path + "/events", {
    signal, headers: { Cookie: hunter, "Last-Event-ID": "0" }
  });
  assert.equal(response.status, 200);
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  async function next(event) {
    for (;;) {
      const end = buffer.indexOf("\n\n");
      if (end < 0) {
        const chunk = await reader.read();
        assert.ok(!chunk.done);
        buffer += chunk.value;
        continue;
      }
      const frame = buffer.slice(0, end);
      buffer = buffer.slice(end + 2);
      if (frame.startsWith(":")) continue;
      const [name, data] = frame.split("\ndata: ");
      assert.equal(name, "event: " + event);
      return JSON.parse(data);
    }
  }
  return {
    async state(tick) {
      const data = await next("state");
      assert.deepEqual(data, { room: await get(hunter) });
      assert.equal(data.room.simulation.tick, tick);
      assert.doesNotMatch(JSON.stringify(data), /actionId|achievedAt|outcome|moves|first/);
    },
    result: () => next("result"),
    close: () => reader.cancel()
  };
}

async function resume(game) {
  const { path, runner, hunter, first, start, host } = game;
  const moves = path + "/simulation/moves";
  await request(path + "/simulation/start", host, start);
  assert.ok((await get(runner)).simulation.submitted);
  assert.equal((await get(hunter)).simulation.tick, 0);
  assert.ok((await request(moves, runner, first)).accepted);
  let stream = await listen(game);
  await stream.state(0);
  for (let tick = 0; tick < 6; tick++) {
    const [r, h] = await Promise.all([get(runner), get(hunter)]);
    if (tick) await request(moves, runner, move(r, "S1", "r" + tick));
    assert.deepEqual(await get(hunter), h);
    await request(moves, hunter, move(h, "S2", "h" + tick));
    await stream.state(tick + 1);
    if (tick === 3) {
      assert.deepEqual(await stream.result(), { status: "success" });
      await stream.close();
      stream = await listen(game);
      await stream.state(4);
    }
  }
  await stream.close();
  const final = await get(runner);
  assert.equal(final.simulation.status, "ended");
  assert.equal(final.simulation.outcome, "success");
  assert.equal((await get(hunter)).simulation.status, "ended");
  await request(moves, runner, move(final, "S1", "late"), 409);
  assert.ok((await request(moves, runner, first)).accepted);
  assert.deepEqual(await get(runner), final);
}

async function concurrentMoves() {
  const { runner, hunter, path } = await setup();
  const moves = path + "/simulation/moves";
  const hold = move(await get(hunter), "S2", "wait");
  await request(moves, hunter, hold);
  for (let i = 1; i < 6; i++) {
    const [r, h] = await Promise.all([get(runner), get(hunter)]);
    const left = move(r, "S1", "step" + i);
    const right = move(h, "S2", "step" + i);
    // Identifiers are scoped by role. Competing writes must not lose a command.
    await Promise.all([request(moves, runner, left), request(moves, hunter, right),
      request(moves, runner, left), request(moves, hunter, right)]);
    assert.equal((await get(runner)).simulation.tick, i + 1);
    assert.equal((await get(hunter)).simulation.tick, i + 1);
  }
}

if (process.argv[2] === "pending") {
  console.log(JSON.stringify(await setup()));
} else if (process.argv[2] === "damaged") {
  const game = JSON.parse(process.env.SIMULATION_FIXTURE);
  for (const cookie of [game.runner, game.hunter]) {
    const room = await get(cookie);
    assert.deepEqual(room.simulation, { status: "unavailable" });
    assert.doesNotMatch(JSON.stringify(room), /checksum|journal_ok|actionId/);
  }
  await request(game.path + "/simulation/moves", game.runner, game.first, 409);
  await request(game.path + "/simulation/start", game.host, game.start, 409);
  const { plan, inning, team } = await get(game.hunter);
  await request(game.path + "/stop", game.hunter, { plan, inning, team });
  assert.deepEqual((await get(game.runner)).simulation, { status: "stopped" });
} else if (process.argv[2] === "truncated") {
  const { game } = JSON.parse(process.env.SIMULATION_FIXTURE);
  for (const cookie of [game.runner, game.hunter]) {
    assert.deepEqual((await get(cookie)).simulation, { status: "unavailable" });
  }
  await request(game.path + "/simulation/moves", game.runner,
    { ...game.first, actionId: "rewind", from: "S1", tick: 5 }, 409);
  await request(game.path + "/simulation/start", game.host, game.start, 409);
  console.log("Truncated history cannot restart or advance");
} else if (process.argv[2] === "restore") {
  const { Pool } = await import("pg");
  const { verifiedJournal, roomColumns } = await import("./dist/lobby.js");
  const db = new Pool();
  const { rows } = await db.query(
    `SELECT ${roomColumns} FROM lab.lobby WHERE simulation IS NOT NULL ORDER BY safety_stopped`);
  await db.end();
  assert.deepEqual(rows.map(r => r.safety_stopped), [false, true]);
  for (const row of rows) {
    const { replay } = await import("./dist/simulation.js");
    const state = replay(verifiedJournal(row));
    assert.equal(state.tick, 0);
    assert.equal(state.pending.actionId, "first");
    assert.equal(state.pending.role, "runner");
  }
  console.log("Restored both journals and stop flags in a separate database");
} else if (process.argv[2] === "before") {
  const game = await setup();
  const stopped = await setup();
  await request(game.path + "/simulation/moves", stopped.runner, game.first, 403);
  const room = await get(stopped.hunter);
  await request(stopped.path + "/stop", stopped.hunter, { plan: room.plan, team: room.team, inning: 1 });
  console.log(JSON.stringify({ game, stopped }));
} else {
  const { game, stopped } = JSON.parse(process.env.SIMULATION_FIXTURE);
  await resume(game);
  await concurrentMoves();
  for (const cookie of [stopped.hunter, stopped.runner]) {
    const room = await get(cookie);
    assert.equal(room.simulation.status, "stopped");
    assert.equal(room.simulation.tick, 0);
    assert.ok(room.safetyStopped);
    await request(stopped.path + "/simulation/moves", cookie, move(room, room.simulation.station, "late"), 409);
  }
  await request(stopped.path + "/simulation/start", stopped.host, stopped.start, 409);
  console.log("Simulation replay, private submissions, SSE publication, cap and stopped restart OK");
}
