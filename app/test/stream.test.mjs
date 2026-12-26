import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter, once } from "node:events";
import { setImmediate as turn } from "node:timers/promises";
import { RoomStreams } from "../dist/room-streams.js";
import { roomView } from "../dist/lobby.js";
import { resultSlot } from "../dist/result-slot.js";

class Response extends EventEmitter {
  frames = [];
  writeHead(status) { this.status = status; return this; }
  write(data) { this.frames.push(data); return true; }
  end() { this.ended = true; this.emit("close"); }
}

const fixture = {
  journal_ok: true, id: "room", plan: "plan", invitation: null,
  host_key: "runner", guest_key: "hunter", host_runs: true,
  state_revision: "1", host_revision: 1, guest_revision: 0,
  host_ready: false, guest_ready: false, safety_stopped: false,
  expires_at: new Date("2100-01-01T00:00:00Z")
};

async function trace(target) {
  const streams = new RoomStreams();
  const response = new Response();
  // Synthetic private fields must not even trigger an extra frame.
  let room = { ...fixture, target, privateLog: [target] };
  streams.subscribe("room", "hunter", response, async () => ({ room: roomView(room, "hunter") }));
  await turn();
  room.privateLog.push(target);
  streams.changed("room");
  await turn();
  room.host_ready = true;
  room.state_revision = "2";
  streams.changed("room");
  await turn();
  streams.shutdown();
  return response.frames;
}

test("same public history gives identical hunter SSE payloads and counts", async () => {
  const left = await trace("station-A");
  const right = await trace("station-B");
  assert.equal(left.length, 2);
  assert.deepEqual(left, right);
  assert.doesNotMatch(left.join(""), /station-|privateLog|target|host_key|guest_key/);
  assert.throws(() => roomView(fixture, "outsider"));
});

test("stop supersedes an in-flight read and disconnect cancels the next one", async () => {
  const streams = new RoomStreams();
  const response = new Response();
  let resolve;
  streams.subscribe("room", "hunter", response, () => new Promise(r => { resolve = r; }));
  streams.changed("room");
  resolve({ room: roomView(fixture, "hunter") });
  await turn();
  assert.deepEqual(response.frames, []);
  resolve({ room: roomView({ ...fixture, safety_stopped: true, state_revision: "2" }, "hunter") });
  await turn();
  assert.equal(response.frames.length, 1);
  assert.match(response.frames[0], /"safetyStopped":true/);
  streams.changed("room");
  response.end();
  resolve({ room: roomView(fixture, "hunter") });
  await turn();
  assert.equal(response.frames.length, 1);
});

test("expiry, lost membership and database failure never reuse an old snapshot", async () => {
  for (const state of [null, { ...fixture, expiresAt: new Date(0) }, new Error("sensitive")]) {
    const streams = new RoomStreams();
    const response = new Response();
    let access = true;
    streams.subscribe("room", "hunter", response, async () => {
      if (access) return { room: roomView(fixture, "hunter") };
      if (state instanceof Error) throw state;
      return state && { room: state };
    });
    await turn();
    access = false;
    const closed = once(response, "close");
    streams.changed("room");
    await closed;
    assert.equal(response.frames.length, state instanceof Error ? 1 : 2);
    if (!(state instanceof Error)) assert.equal(response.frames[1], "event: closed\ndata: {}\n\n");
  }
});

const slot = {
  now: 10, endedAt: null, stopped: false,
  continuity: { through: 10, receivedAt: 10 },
  result: { value: "success", confirmedAt: 9, secret: "station-A" }
};

test("result publication checks the deadline and cannot be replayed", () => {
  assert.throws(() => resultSlot(10, 9));
  const publish = resultSlot(8, 10);
  assert.equal(publish({ ...slot, now: 9 }), null);
  assert.deepEqual(publish(slot), { status: "success" });
  assert.equal(publish(slot), null);
  assert.deepEqual(resultSlot(10, 10)({ ...slot, result: { value: "failure", confirmedAt: 10 } }),
    { status: "failure" });
});

test("unconfirmed result is pending only when continuity was verified on time", () => {
  for (const result of [null, { value: "success", confirmedAt: 11 }]) {
    assert.deepEqual(resultSlot(8, 10)({ ...slot, result }), { status: "pending" });
  }
  for (const change of [{ continuity: null }, { continuity: { through: 9, receivedAt: 9 } },
    { continuity: { through: 10, receivedAt: 11 } }, { now: 11 }, { stopped: true },
    { now: 9, stopped: true }, { now: 9, endedAt: 9 }, { continuity: { through: 10, receivedAt: 9 } },
    { endedAt: 9 }, { endedAt: 10 }, { endedAt: 10, result: null }]) {
    const publish = resultSlot(8, 10);
    assert.equal(publish({ ...slot, ...change }), null);
    assert.equal(publish(slot), null);
  }
});
