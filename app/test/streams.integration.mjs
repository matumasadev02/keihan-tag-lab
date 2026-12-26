// Run only in smoke.sh's temporary API container. No browser storage or UI.
import assert from "node:assert/strict";

const base = "http://127.0.0.1:3100/api";
const timeout = AbortSignal.timeout(20000);
const post = async (path, cookie, body, expected = 200) => {
  const response = await fetch(base + path, {
    method: "POST", signal: timeout, body: JSON.stringify(body),
    headers: { Cookie: cookie, "Content-Type": "application/json", "X-Lab-Request": "1" }
  });
  if (expected) assert.equal(response.status, expected, path);
  return {
    status: response.status, room: (await response.json()).room,
    cookie: response.headers.get("set-cookie")?.split(";")[0]
  };
};
const session = async Cookie => (await (await fetch(base + "/session", {
  headers: { Cookie }, signal: timeout
})).json()).room;
const create = () => post("/rooms", "", {}, 201);
const join = room => post("/join", "", { code: room.invitation }, 201);
const ready = (room, value) => ({ plan: room.plan, inning: 1, revision: room.revision, ready: value });
const stop = ({ plan, inning, team }) => ({ plan, inning, team });

const a = await create();
const route = "/rooms/" + a.room.id;
async function listen(Cookie, expected = 200, last = "") {
  const response = await fetch(base + route + "/events", {
    headers: { Cookie, "Last-Event-ID": last }, signal: timeout
  });
  assert.equal(response.status, expected);
  if (expected !== 200) return response.body.cancel();
  assert.match(response.headers.get("content-type"), /^text\/event-stream/);
  assert.match(response.headers.get("cache-control"), /no-store/);
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  async function next() {
    for (;;) {
      const end = buffer.indexOf("\n\n");
      if (end >= 0) {
        const frame = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        if (frame === ": keepalive") continue;
        return frame;
      }
      const { value, done } = await reader.read();
      if (done) return null;
      buffer += value;
    }
  }
  return {
    disconnect: () => reader.cancel(),
    async state() {
      const frame = await next();
      assert.match(frame, /^event: state\ndata: /);
      const data = JSON.parse(frame.split("\ndata: ")[1]);
      assert.deepEqual(data, { room: await session(Cookie) });
      assert.doesNotMatch(frame, /host_key|guest_key|keihan_session/);
      return data.room;
    },
    async closed() {
      assert.equal(await next(), "event: closed\ndata: {}");
      assert.equal(await next(), null);
    }
  };
}

let left = await listen(a.cookie);
assert.deepEqual(await left.state(), a.room);
await post(route + "/stop", a.cookie, stop(a.room), 409);
const b = await join(a.room);
const first = await left.state();
const right = await listen(b.cookie);
assert.deepEqual(await right.state(), b.room);
assert.equal(first.team, "A");
assert.equal(b.room.team, "B");
assert.deepEqual([first.role, b.room.role].sort(), ["hunter", "runner"]);
assert.equal(first.invitation, null);
assert.equal(first.stateRevision, 1);
const outsider = await create();
for (const cookie of ["", outsider.cookie]) {
  await listen(cookie, 403);
  await post(route + "/stop", cookie, stop(first), 403);
}
await post(route + "/stop", a.cookie, stop(b.room), 403);
await post(route + "/stop", a.cookie, stop(a.room), 409);
await post(route + "/stop", a.cookie, { ...stop(first), inning: 2 }, 400);

// Exercise the client contract with a real transport and a count of attempted
// requests. The server rejecting a request is not evidence of local blocking.
function simulatedDevice(cookie) {
  let current = null;
  let target = null;
  let confirmed = false;
  let readyRequests = 0;
  const matches = room => target && room?.paired &&
    ["id", "plan", "inning", "team"].every(k => room[k] === target[k]);
  return {
    receive(room) {
      current = room;
      if (matches(room) && room.safetyStopped) confirmed = true;
    },
    stopOffline() { target = current; },
    retry() {
      if (!matches(current)) return null;
      return post("/rooms/" + target.id + "/stop", cookie, stop(target));
    },
    markReady(value) {
      if (target || !current?.paired || current.safetyStopped) return null;
      readyRequests++;
      return post("/rooms/" + current.id + "/ready", cookie, ready(current, value));
    },
    counts() { return { readyRequests, confirmed }; }
  };
}
const device = simulatedDevice(a.cookie);
device.receive(first);
await device.markReady(true);
device.receive(await left.state());
assert.ok((await right.state()).otherReady);
assert.deepEqual(device.counts(), { readyRequests: 1, confirmed: false });
await left.disconnect();
device.stopOffline();
assert.equal(device.markReady(false), null);
await post(route + "/ready", b.cookie, ready(b.room, true));
const marked = await right.state();
assert.equal(marked.ready, true);
await post(route + "/ready", b.cookie, ready(marked, false));
await right.state();
left = await listen(a.cookie, 200, "1");
const latest = await left.state();
assert.equal(latest.stateRevision, 4);
assert.equal(latest.otherReady, false);
assert.equal(latest.safetyStopped, false);
device.receive(latest);
assert.equal(device.markReady(false), null);
assert.deepEqual(device.counts(), { readyRequests: 1, confirmed: false });
for (const wrong of [null, outsider.room, b.room, { ...latest, inning: 2 }, { ...latest, plan: a.room.plan }]) {
  device.receive(wrong);
  assert.equal(device.retry(), null);
}
// Ignore the first response, then retry. No extra event or second state change.
device.receive(latest);
await device.retry();
assert.equal(device.markReady(false), null);
assert.deepEqual(device.counts(), { readyRequests: 1, confirmed: false });
const stopped = await left.state();
const other = await right.state();
assert.equal(stopped.stateRevision, 5);
assert.equal(other.stateRevision, 5);
assert.ok(stopped.safetyStopped && other.safetyStopped);
const receipt = await device.retry();
assert.deepEqual(receipt.room, stopped);
device.receive(receipt.room);
assert.equal(device.markReady(true), null);
device.receive(latest); // A delayed active snapshot after confirmation must not resume operations.
assert.equal(device.markReady(true), null);
assert.deepEqual(device.counts(), { readyRequests: 1, confirmed: true });
await post(route + "/ready", a.cookie, ready(latest, true), 409);
await post(route + "/leave", b.cookie, {});
await Promise.all([left.closed(), right.closed()]);
for (const cookie of [a.cookie, b.cookie]) {
  await listen(cookie, 403, "5");
  device.receive(await session(cookie));
  assert.equal(device.retry(), null);
}
await post(route + "/stop", a.cookie, stop(first), 403);

// Either ordering of ready and two simultaneous stops must yield one latched stop.
const guest = await join(outsider.room);
const host = await session(outsider.cookie);
const path = "/rooms/" + host.id;
await post(path + "/ready", outsider.cookie, ready(host, true));
const [attempt, one, two] = await Promise.all([
  post(path + "/ready", guest.cookie, ready(guest.room, true), null),
  post(path + "/stop", guest.cookie, stop(guest.room)),
  post(path + "/stop", outsider.cookie, stop(host))
]);
assert.ok([200, 409].includes(attempt.status));
assert.equal(one.room.stateRevision, attempt.status === 200 ? 4 : 3);
assert.equal(one.room.stateRevision, two.room.stateRevision);
for (const cookie of [guest.cookie, outsider.cookie]) {
  const room = await session(cookie);
  assert.ok(room.safetyStopped && !room.ready && !room.otherReady);
}
console.log("SSE authorization, reconnect, safety stop, race and revocation OK");
