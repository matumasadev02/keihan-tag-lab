// Host-side test for a disposable stage-test.sh project.
import assert from "node:assert/strict";
assert.match(process.env.LAB_STAGE_PROJECT ?? "", /^keihan-stage-[a-f0-9]{20}$/);
const origin = "https://localhost:8443";
const signal = AbortSignal.timeout(15000);
async function post(path, cookie, body, status = 200, source = origin) {
  const res = await fetch(origin + "/api" + path, {
    method: "POST", signal, headers: {
      Origin: source, Cookie: cookie, "Content-Type": "application/json", "X-Lab-Request": "1"
    }, body: JSON.stringify(body)
  });
  assert.equal(res.status, status);
  const set = res.headers.get("set-cookie");
  if (status === 201) assert.ok(set?.includes("HttpOnly; SameSite=Strict; Path=/; Secure"));
  return { ...await res.json(), cookie: set?.split(";")[0] };
}
await post("/rooms", "", {}, 403, "http://localhost:8443");
const a = await post("/rooms", "", {}, 201);
const path = "/rooms/" + a.room.id;
for (const route of ["/series/start", "/series/actions"]) {
  await post(path + route, a.cookie, {}, 404);
}
const res = await fetch(origin + "/api" + path + "/events", { signal, headers: { Cookie: a.cookie } });
assert.equal(res.status, 200);
assert.match(res.headers.get("content-type"), /^text\/event-stream/);
const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
let buffer = "";
async function state() {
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
    assert.match(frame, /^event: state\ndata: /);
    return JSON.parse(frame.split("\ndata: ")[1]).room;
  }
}
assert.equal((await state()).paired, false);
const b = await post("/join", "", { code: a.room.invitation }, 201);
const host = await state();
assert.ok(host.paired && !host.invitation);
await reader.cancel();
const { plan, inning } = host;
for (const [cookie, room] of [[a.cookie, host], [b.cookie, b.room]]) {
  await post(path + "/ready", cookie, { plan, inning, revision: room.revision, ready: true });
}
await post(path + "/simulation/start", a.cookie, { plan, inning, stateRevision: host.stateRevision + 2 });
await post(path + "/simulation/moves", host.role === "runner" ? a.cookie : b.cookie,
  { plan, inning, tick: 0, actionId: "first", from: "S0", to: "S1" });
await post(path + "/stop", b.cookie, { plan, inning, team: "B" });
console.log("TLS, origin, secure cookies, live SSE and stopped journal OK");
