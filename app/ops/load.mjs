// Run only via load.sh. The API and generator are separate processes in one container.
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { Pool } from "pg";

const count = Number(process.argv[2]);
const series = process.argv[3] === "series";
const clock = series || process.argv[3] === "clock";
const full = process.argv[3] === "full";
const rounds = full ? 180 : 6;
const interval = full ? 5000 : 500;
const url = "http://127.0.0.1:3100/api/rooms/";
const peers = [];
const samples = [];
let completed = 0;
let phase = "setup";
function check(value) {
  if (!value) throw new Error("invalid response");
}
async function post(peer, action, body, racing = false) {
  const response = await fetch(url + peer.id + "/" + action, {
    method: "POST", signal: AbortSignal.timeout(10000),
    headers: { Cookie: peer.cookie, "Content-Type": "application/json", "X-Lab-Request": "1" },
    body: JSON.stringify({ plan: peer.plan, inning: 1, ...body })
  });
  if (racing) {
    const receipt = await response.json();
    if (response.status === 409) check(receipt.error === "unavailable");
    else check(response.status === 200 && receipt.accepted === true &&
      receipt.actionId === body.actionId && receipt.ownRevision === body.ownRevision);
    return { status: response.status, receipt };
  }
  check(response.status === 200);
  return response.json();
}
async function connect(peer, previous = null) {
  const res = await fetch(url + peer.id + "/events", {
    headers: { Cookie: peer.cookie }, signal: AbortSignal.timeout(rounds * interval + 120000)
  });
  check(res.status === 200);
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  peer.close = () => reader.cancel();
  peer.next = async (closing = false) => {
    for (;;) {
      const end = buffer.indexOf("\n\n");
      if (end < 0) {
        const chunk = await reader.read();
        check(!chunk.done);
        buffer += chunk.value;
        continue;
      }
      const frame = buffer.slice(0, end);
      buffer = buffer.slice(end + 2);
      if (frame === ": keepalive") continue;
      const [name, data] = frame.split("\ndata: ");
      if (closing) {
        check(name === "event: closed" && data === "{}" && buffer === "");
        check((await reader.read()).done);
        return;
      }
      if (name === "event: result") {
        check(peer.team === "B" && (series ? peer.room.match.at === 393 : peer.room.simulation.tick === 4) &&
          JSON.parse(data).status === "success" && !peer.result);
        peer.result = true;
        continue;
      }
      check(name === "event: state");
      const { room } = JSON.parse(data);
      check(room.id === peer.id && room.plan === peer.plan && room.team === peer.team &&
        room.role === (peer.team === "A" ? "runner" : "hunter") &&
        room.stateRevision > (peer.room?.stateRevision ?? -1) && (!room.safetyStopped || (clock && room.match?.status === "stopped")));
      peer.room = room;
      return room;
    }
  };
  const snapshot = await peer.next();
  if (previous) check(JSON.stringify(snapshot) === JSON.stringify(previous));
  else check(snapshot.stateRevision === 1);
}
async function setup() {
  check(/^keihan-load-[a-f0-9]{20}$/.test(process.env.LAB_DISPOSABLE) &&
    process.env.LAB_LOCAL_HTTP === "1" && process.env.PGHOST === "db" &&
    process.env.PGDATABASE === "lab" && [1, 10, 30].includes(count));
  const db = new Pool();
  try {
    check((await db.query("SELECT 1 FROM lab.lobby LIMIT 1")).rowCount === 0);
    // Seed paired fixtures. Admission and invitation throttling are outside this test.
    for (let i = 0; i < count; i++) {
      const id = randomUUID();
      const plan = randomUUID();
      const keys = ["A", "B"].map(team => {
        const token = randomBytes(32).toString("hex");
        peers.push({ id, plan, team, cookie: "keihan_session=" + token });
        return createHash("sha256").update(token).digest("hex");
      });
      await db.query(`INSERT INTO lab.lobby
        (id, plan, host_key, guest_key, host_runs, expires_at, host_revision, state_revision)
        VALUES ($1,$2,$3,$4,true,now()+interval '1 hour',1,1)`, [id, plan, ...keys]);
    }
  } finally {
    await db.end();
  }
  await Promise.all(peers.map(p => connect(p)));
}
async function ready(index, measure) {
  const value = index % 2 === 0;
  const revision = 1 + 2 * (index + 1);
  const requests = peers.map(p => {
    p.sent = performance.now();
    return post(p, "ready", { ready: value, revision: p.room.revision });
  });
  const deliveries = peers.map(async (peer, i) => {
    let received;
    do {
      const room = await peer.next();
      check(room.stateRevision <= revision);
      if (room.otherReady === value) received ??= performance.now();
    } while (peer.room.stateRevision < revision);
    check(peer.room.ready === value && peer.room.otherReady === value && received !== undefined);
    if (measure) samples.push(received - peers[i ^ 1].sent);
  });
  await Promise.all([...requests, ...deliveries]);
}
async function simulate() {
  await ready(rounds, false);
  await Promise.all(peers.filter(p => p.team === "A").map(p =>
    post(p, "simulation/start", { stateRevision: p.room.stateRevision })));
  await Promise.all(peers.map(async p => check((await p.next()).simulation.tick === 0)));
  for (let tick = 0; tick < 6; tick++) {
    await Promise.all(peers.map(async p => {
      const receipt = await post(p, "simulation/moves", {
        actionId: "move-" + tick, tick, from: p.room.simulation.station, to: p.team === "A" ? "S1" : "S2"
      });
      check(receipt.accepted && receipt.tick === tick);
      while (p.room.simulation.tick === tick) await p.next();
      check(p.room.simulation.tick === tick + 1);
    }));
  }
  for (const p of peers) check(p.room.simulation.status === "ended" && !!p.result === (p.team === "B"));
}
async function clockStop() {
  const hosts = peers.filter(p => p.team === "A");
  const mode = series ? "series" : "match";
  await ready(0, false);
  await Promise.all(hosts.map(p => post(p, mode + "/start", { stateRevision: p.room.stateRevision })));
  await Promise.all(peers.map(async p => check((await p.next()).match.at === 0)));
  function command(p) {
    const { ownRevision, choices, at } = p.room.match;
    const selected = p.team === "A" && at === 174 ? choices.find(c => c.stationId === (series ? "jr_tenma" : "jr_sakuranomiya"))
      : series && p.team === "A" && at === 334 ? choices.find(c => c.kind === "check-in")
      : p.team === "B" && at === 0 ? choices.find(c => c.kind === "walk")
      : choices.find(c => c.kind === "wait") ?? choices[0];
    return { ownRevision, choiceId: selected.choiceId, actionId: "move-" + ownRevision };
  }
  const { schedule } = await import("./dist/rail-clock.js");
  for (const at of schedule.filter(t => t > 0 && t <= (series ? 722 : 234))) {
    await Promise.all(peers.map(async p => {
      check((await post(p, mode + "/actions", command(p))).accepted);
      while (p.room.match.at < at) await p.next();
      check(p.room.match.at === at);
    }));
    completed++;
  }
  if (series) {
    for (const p of peers) {
      check(p.room.match.at === 722 && p.room.match.mission.id === 3);
      if (p.team === "A") check(p.room.match.history.map(m => m.status).join() === "success,unissued,active");
      else check(p.result && !("history" in p.room.match));
    }
  }
  phase = "clock-reconnect";
  await Promise.all(peers.filter(p => p.team === "B").map(async p => {
    const before = p.room;
    await p.close();
    p.room = null;
    await connect(p, before);
  }));
  phase = "clock-stop";
  const moves = peers.map(p => command(p));
  const requests = peers.map((p, i) => post(p, mode + "/actions", moves[i], true));
  const stops = hosts.map(p => {
    p.sent = performance.now();
    return post(p, "stop", { team: p.team });
  });
  const deliveries = peers.map(async (p, i) => {
    do { await p.next(); } while (!p.room.safetyStopped);
    samples.push(performance.now() - peers[i & ~1].sent);
    check(JSON.stringify(p.room.match) === '{"status":"stopped"}');
  });
  const [receipts] = await Promise.all([Promise.all(requests), ...stops, ...deliveries]);
  await Promise.all(peers.map(async (p, i) => {
    const retry = await post(p, mode + "/actions", moves[i], true);
    check(JSON.stringify(retry) === JSON.stringify(receipts[i]));
    // Choice zero is legal before and after the contested pair.
    // A pair of accepted commands advances both seats.
    const advanced = receipts[i].status === 200 && receipts[i ^ 1].status === 200;
    const ownRevision = moves[i].ownRevision + Number(advanced);
    const res = await post(p, mode + "/actions", { ownRevision, choiceId: 0, actionId: "after-stop" }, true);
    check(res.status === 409);
    const stopped = p.room;
    await p.close();
    p.room = null;
    await connect(p, stopped);
  }));
}
async function bounded(operation, timeout = 15000) {
  let timer;
  try {
    await Promise.race([operation, new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error("timeout")), timeout);
    })]);
  } finally {
    clearTimeout(timer);
  }
}
try {
  await bounded(setup());
  phase = "ready";
  const start = performance.now();
  let durationMs;
  if (clock) {
    phase = "clock";
    await bounded(clockStop(), series ? 60000 : 15000);
    durationMs = Math.round(performance.now() - start);
  } else {
    for (let i = 0; i < rounds; i++) {
      await sleep(Math.max(0, start + i * interval - performance.now()));
      await bounded(ready(i, true));
      completed++;
      if (completed % 30 === 0) console.log({ rooms: count, completed });
    }
    await sleep(Math.max(0, start + rounds * interval - performance.now()));
    durationMs = Math.round(performance.now() - start);
    phase = "simulation";
    await bounded(simulate());
  }
  phase = "closure";
  await bounded(Promise.all(peers.filter(p => p.team === "A").map(async p => {
    const res = await fetch(url + p.id + "/leave", {
      method: "POST", signal: AbortSignal.timeout(10000), body: "{}",
      headers: { Cookie: p.cookie, "Content-Type": "application/json", "X-Lab-Request": "1" }
    });
    check(res.status === 200 && (await res.json()).room === null);
  })));
  await bounded(Promise.all(peers.map(p => p.next(true))));
  samples.sort((a, b) => a - b);
  check(samples.length === peers.length * (clock ? 1 : rounds));
  const percentile = q => Math.ceil(samples[Math.ceil(q * samples.length) - 1]);
  console.log(JSON.stringify({
    rooms: count, connections: peers.length, ...(clock ? { measure: "stop-to-sse" } : { rounds, interval }), durationMs, samples: samples.length,
    p50Ms: percentile(.50), p95Ms: percentile(.95), maxMs: percentile(1), simulations: count
  }));
} catch {
  // Do not print bodies, session credentials, DB errors or room identifiers.
  console.error(JSON.stringify({ failed: true, rooms: count, phase, completed }));
  process.exit(1);
}
