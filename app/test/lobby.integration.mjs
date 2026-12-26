// Executed inside the API container, against the disposable smoke database only.
import assert from "node:assert/strict";
const base = "http://127.0.0.1:3100";
const headers = { "Content-Type": "application/json", "X-Lab-Request": "1", Origin: base };

async function call(path, cookie, body, status, extra = {}) {
  const res = await fetch(base + "/api" + path, {
    method: body ? "POST" : "GET",
    headers: { ...headers, Cookie: cookie ?? "", ...extra },
    body: body && JSON.stringify(body)
  });
  if (status) assert.equal(res.status, status, path);
  assert.equal(res.headers.get("cache-control"), "no-store");
  const json = await res.json();
  assert.doesNotMatch(JSON.stringify(json), /host_key|guest_key|keihan_session/);
  const set = res.headers.get("set-cookie");
  if (set) assert.match(set, /HttpOnly; SameSite=Strict/);
  return { status: res.status, room: json.room, cookie: set?.split(";")[0] };
}
const create = () => call("/rooms", null, {}, 201);
const session = async cookie => (await call("/session", cookie, null, 200)).room;
const ready = (room, value) => ({ inning: 1, plan: room.plan, revision: room.revision, ready: value });
if (process.argv[2] === "expired") {
  const { cookie, code } = JSON.parse(process.env.EXPIRED_FIXTURE);
  assert.equal(await session(cookie), null);
  await call("/join", null, { code }, 409);
  console.log("Expired invite and session rejected");
  process.exit(0);
}

const page = await fetch(base);
assert.equal(page.status, 200);
assert.match(await page.text(), /京阪/);
assert.equal(await session("keihan_session=invalid"), null);
await call("/rooms", null, {}, 403, { Origin: "https://unrelated.invalid" });
await call("/rooms", null, {}, 403, { "X-Lab-Request": "" });
await call("/join", null, { code: "short" }, 400);
const a = await create();
const route = "/rooms/" + a.room.id;
const invite = { code: a.room.invitation };
assert.match(invite.code, /^[0-9A-F]{8}$/);
assert.equal(a.room.role, null);
await call(route + "/ready", a.cookie, ready(a.room, true), 409);
await call("/join", a.cookie, invite, 409);
const joins = await Promise.all([1, 2].map(() => call("/join", null, invite)));
assert.deepEqual(joins.map(j => j.status).sort(), [201,409]);
const b = joins.find(j => j.status === 201);
assert.notEqual(b.cookie, a.cookie);
assert.equal(b.room.invitation, null);
await call("/join", null, invite, 409);
const first = await session(a.cookie);
assert.equal(first.invitation, null);
assert.deepEqual([first.role, b.room.role].sort(), ["hunter","runner"]);
assert.equal(first.plan, b.room.plan);
assert.notEqual(first.plan, a.room.plan);
assert.equal(first.revision, a.room.revision + 1);
// Requests composed before roles were visible must stay invalid after pairing.
await call(route + "/ready", a.cookie, ready(a.room, true), 409);
await call(route + "/ready", a.cookie, { ...ready(first, true), plan: a.room.plan }, 409);
assert.equal((await session(a.cookie)).ready, false);
const other = await create();
const path = route + "/ready";
const action = ready(first, true);
await call(path, null, action, 403);
await call(path, other.cookie, action, 403);
await call(route + "/leave", other.cookie, {}, 403);
await call(path, a.cookie, { ...action, team: "B" }, 400);
await call(path, a.cookie, { ...action, ready: "false" }, 400);
await call(path, a.cookie, { ...action, inning: 2 }, 400);
await call(path, a.cookie, { ...action, plan: other.room.plan }, 409);
await Promise.all([call(path, a.cookie, action, 200), call(path, b.cookie, ready(b.room, true), 200)]);
const both = await session(a.cookie);
assert.ok(both.ready && both.otherReady);
await call(path, a.cookie, ready(both, false), 200);
await call(path, a.cookie, action, 409);
const after = await session(b.cookie);
assert.ok(after.ready && !after.otherReady);
await call(route + "/leave", b.cookie, {}, 200);
for (const cookie of [a.cookie,b.cookie]) {
  assert.equal(await session(cookie), null);
  await call(path, cookie, action, 403);
}
assert.equal((await session(other.cookie)).id, other.room.id);
console.log(JSON.stringify({ cookie: other.cookie, code: other.room.invitation }));
