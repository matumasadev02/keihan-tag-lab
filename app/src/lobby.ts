import { appendRail, clockView, railPlan, railView, validCommand, verifiedRail, type RailEntry, type RailPlan } from "./rail.js";
import { isMove, liveResult, replay, simulationView, submit, type Journal } from "./simulation.js";
import { RoomStreams } from "./room-streams.js";
import { createHash, randomBytes, randomInt, randomUUID } from "node:crypto";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { Pool } from "pg";

const lifetime = 3600;
const cookie = "keihan_session";
const digest = (token: string) => createHash("sha256").update(token).digest("hex");
const randomToken = () => randomBytes(32).toString("hex");
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
export type Room = {
  journal_ok: boolean;
  simulation: Journal | RailPlan | null;
  rail_log: RailEntry[];
  state_revision: string;
  safety_stopped: boolean;
  id: string;
  invitation: string | null;
  host_key: string;
  guest_key: string | null;
  host_runs: boolean;
  plan: string;
  expires_at: Date;
  host_ready: boolean;
  guest_ready: boolean;
  host_revision: number;
  guest_revision: number;
};

function identity(req: FastifyRequest) {
  const token = req.headers.cookie?.match(/(?:^|;\s*)keihan_session=([a-f0-9]{64})(?:;|$)/)?.[1];
  return token ? digest(token) : null;
}

function setSession(reply: FastifyReply, token: string) {
  // Only the loopback Compose setup opts into plain HTTP.
  const secure = process.env.LAB_LOCAL_HTTP === "1" ? "" : "; Secure";
  reply.header("Set-Cookie", `${cookie}=${token}; Max-Age=${lifetime}; HttpOnly; SameSite=Strict; Path=/${secure}`);
}

// The digest covers the room, plan, seats and the entire JSONB journal, including
// a single unpaired command. Only the boolean comparison reaches application code.
const checksum = (column: "simulation" | "$1") =>
  `lab.journal_checksum(id, plan, host_runs, host_key, guest_key, ${column})`;
const matches = `((simulation IS NULL AND simulation_checksum IS NULL) OR
  (simulation IS NOT NULL AND simulation_checksum IS NOT NULL AND
   simulation_checksum = ${checksum("simulation")})) IS TRUE`;
export const roomColumns = `id, plan, invitation, expires_at, host_key, guest_key, host_runs,
  host_ready, guest_ready, host_revision, guest_revision, state_revision, safety_stopped,
  simulation, lab.rail_log(id) AS rail_log, ${matches} AS journal_ok`;

// Reject a structurally valid but truncated sequence as well as malformed data.
// A private submission leaves the persisted shared revision unchanged.
export function verifiedJournal(room: Room) {
  const log = room.simulation;
  if (log?.version !== 1 || !room.journal_ok || room.rail_log?.length) return null;
  const state = replay(log);
  if (!state) return null;
  const expected = log.startRevision + 1 + state.tick * 2 + (room.safety_stopped ? 2 : 0);
  return Number.isSafeInteger(expected) && String(expected) === room.state_revision ? log : null;
}

export function roomView(room: Room, key: string) {
  if (room.host_key !== key && room.guest_key !== key) throw new Error("Not a member");
  const host = room.host_key === key;
  const paired = room.guest_key !== null;
  const role = host === room.host_runs ? "runner" : "hunter";
  const rail = room.simulation?.version === 2 ? railView(room, role) : undefined;
  const match = room.simulation?.version === 3 || room.simulation?.version === 4 ? clockView(room, role) : undefined;
  const simulation = rail || match || (room.simulation == null && room.journal_ok && !room.rail_log?.length) ? undefined
    : simulationView(verifiedJournal(room), role, room.safety_stopped);
  // Pending is private (+1). A damaged clock journal must supersede it
  // for both seats (+2). Stop already advances the stored revision by 2.
  const privateStep = rail ? ("ownRevision" in rail ? rail.ownRevision : 65)
    : match?.status === "unavailable" ? 2
    : match?.status === "stopped" ? 1
    : match && "submitted" in match && match.submitted ? 1
    : simulation && "submitted" in simulation && simulation.submitted ? 1 : 0;
  return {
    id: room.id,
    plan: room.plan,
    inning: 1,
    stateRevision: Number(room.state_revision) + privateStep,
    ...(simulation && { simulation }),
    ...(rail && { rail }),
    ...(match && { match }),
    safetyStopped: room.safety_stopped,
    expiresAt: room.expires_at,
    invitation: host ? room.invitation : null,
    paired,
    team: host ? "A" : "B",
    role: paired ? role : null,
    revision: host ? room.host_revision : room.guest_revision,
    ready: host ? room.host_ready : room.guest_ready,
    otherReady: host ? room.guest_ready : room.host_ready,
  };
}

function exactBody(value: unknown, names: string[]): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    && Object.keys(value).length === names.length && names.every(k => Object.hasOwn(value, k));
}

export function registerLobby(api: FastifyInstance, db: Pool) {
  const stage = process.env.LAB_STAGE_TLS === "1";
  if (stage && process.env.LAB_LOCAL_HTTP === "1") throw new Error("Conflicting transport modes");
  const streams = new RoomStreams();
  api.addHook("preClose", async () => streams.shutdown());
  const attempts = new Map<string, number>();
  let reset = Date.now() + 60000;
  const invalid = (reply: FastifyReply) => reply.code(400).send({ error: "invalid" });
  const denied = (reply: FastifyReply) => reply.code(403).send({ error: "denied" });
  const unavailable = (reply: FastifyReply) => reply.code(409).send({ error: "unavailable" });

  api.addHook("onRequest", async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    if (process.env.LAB_LOCAL_HTTP === "1" &&
        !/^(?:localhost|127\.0\.0\.1)(?::[0-9]+)?$/.test(req.headers.host ?? "")) return denied(reply);
    // The private proxy preserves Host. Never derive the allowed origin from forwarding headers.
    if (stage && req.headers.host !== "localhost:8443") return denied(reply);
    if (req.method === "GET") return;
    // The client always uses same-origin JSON requests. No CORS grants.
    const origin = req.headers.origin;
    const expectedOrigin = stage ? "https://localhost:8443" : `${req.protocol}://${req.headers.host}`;
    if (req.headers["x-lab-request"] !== "1" ||
        (origin && origin !== expectedOrigin) ||
        req.headers["content-type"] !== "application/json") return denied(reply);
  });
  api.setErrorHandler((error: {statusCode?: number}, _req, reply) => {
    if (error.statusCode && error.statusCode < 500) return invalid(reply);
    return reply.code(503).send({ error: "unavailable" });
  });

  async function current(key: string | null) {
    if (!key) return;
    const result = await db.query<Room>(
      `SELECT ${roomColumns} FROM lab.lobby WHERE (host_key=$1 OR guest_key=$1) AND expires_at > clock_timestamp()`, [key]);
    return result.rows[0];
  }
  api.get("/session", async req => {
    const key = identity(req);
    const room = await current(key);
    return { room: room && key ? roomView(room, key) : null };
  });

  api.get<{Params: {id: string}}>("/rooms/:id/events", async (req, reply) => {
    const key = identity(req);
    const id = req.params.id;
    if (!key || (await current(key))?.id !== id) return denied(reply);
    reply.hijack();
    streams.subscribe(id, key, reply.raw, async previousTick => {
      const room = await current(key);
      if (room?.id !== id) return null;
      const view = roomView(room, key);
      let result = null;
      if (view.role === "hunter" && !room.safety_stopped) {
        if (view.simulation?.status === "running" && room.simulation?.version === 1) {
          result = liveResult(room.simulation, previousTick);
        } else if (view.match?.status === "running") {
          result = verifiedRail(room)?.notice?.(previousTick) ?? null;
        }
      }
      return { room: view, result };
    });
  });

  async function admit(req: FastifyRequest, reply: FastifyReply, invite?: string) {
    if (Date.now() >= reset) {
      attempts.clear();
      reset = Date.now() + 60000;
    }
    const count = attempts.get(req.ip) ?? 0;
    if (count >= 20) return reply.code(429).send({ error: "limit" });
    attempts.set(req.ip, count + 1);
    if (await current(identity(req))) return unavailable(reply);

    const token = randomToken();
    const key = digest(token);
    let room: Room | undefined;
    if (invite) {
      // The row update consumes the code. Concurrent joins cannot take the same seat.
      const result = await db.query<Room>(
        `UPDATE lab.lobby SET invitation=NULL, guest_key=$1, plan=$3, host_revision=host_revision+1, state_revision=state_revision+1
         WHERE invitation=$2 AND guest_key IS NULL AND expires_at > clock_timestamp() RETURNING ${roomColumns}`,
        [key, invite, randomUUID()]);
      room = result.rows[0];
    } else {
      await db.query("DELETE FROM lab.lobby WHERE expires_at <= clock_timestamp()");
      for (let i = 0; i < 3 && !room; i++) {
        const result = await db.query<Room>(
          `INSERT INTO lab.lobby (id, invitation, host_key, host_runs, plan, expires_at)
           VALUES ($1,$2,$3,$4,$5,clock_timestamp()+$6*interval '1 second')
           ON CONFLICT (invitation) DO NOTHING RETURNING ${roomColumns}`,
          [randomUUID(), randomBytes(4).toString("hex").toUpperCase(), key, randomInt(2) === 0,
            randomUUID(), lifetime]);
        room = result.rows[0];
      }
    }
    if (!room) return unavailable(reply);
    streams.changed(room.id);
    setSession(reply, token);
    return reply.code(201).send({ room: roomView(room, key) });
  }

  api.post("/rooms", async (req, reply) =>
    exactBody(req.body, []) ? admit(req, reply) : invalid(reply));
  api.post("/join", async (req, reply) => {
    const b = req.body;
    if (!exactBody(b, ["code"]) || typeof b.code !== "string" ||
        !/^[0-9A-F]{8}$/.test(b.code)) return invalid(reply);
    return admit(req, reply, b.code);
  });

  api.post<{Params: {id: string}}>("/rooms/:id/ready", async (req, reply) => {
    const b = req.body;
    if (!exactBody(b, ["plan", "inning", "revision", "ready"]) ||
        typeof b.plan !== "string" || !uuid.test(b.plan) || b.inning !== 1 ||
        typeof b.revision !== "number" || !Number.isSafeInteger(b.revision) ||
        b.revision < 0 || b.revision >= 2147483647 || typeof b.ready !== "boolean") return invalid(reply);
    const key = identity(req);
    const room = await current(key);
    if (!key || !room || req.params.id !== room.id) return denied(reply);
    // Each team updates only its own revision. Delayed requests cannot undo a withdrawal.
    const side = room.host_key === key ? "host" : "guest";
    const result = await db.query<Room>(
      `UPDATE lab.lobby SET state_revision=state_revision+1, ${side}_ready=$1, ${side}_revision=${side}_revision+1
       WHERE id=$2 AND ${side}_key=$3 AND plan=$4 AND ${side}_revision=$5
         AND NOT safety_stopped AND simulation IS NULL AND simulation_checksum IS NULL AND guest_key IS NOT NULL AND expires_at > clock_timestamp() RETURNING ${roomColumns}`,
      [b.ready, room.id, key, b.plan, b.revision]);
    if (!result.rowCount) return unavailable(reply);
    streams.changed(room.id);
    return { room: roomView(result.rows[0], key) };
  });

  // Explicit local test action only. Pairing and both ready flags alone never start a game.
  function start(mode: 1 | RailPlan["version"]) {
    return async (req: FastifyRequest<{Params: {id: string}}>, reply: FastifyReply) => {
      const b = req.body;
      if (!exactBody(b, ["plan", "inning", "stateRevision"]) || b.inning !== 1 ||
          typeof b.plan !== "string" || !uuid.test(b.plan) || typeof b.stateRevision !== "number" ||
          !Number.isSafeInteger(b.stateRevision) || b.stateRevision < 0) return invalid(reply);
      const key = identity(req);
      const id = req.params.id;
      if (!key || !uuid.test(id)) return denied(reply);
      const log: Journal | RailPlan = mode !== 1 ? railPlan(b.stateRevision, mode) : { version: 1, startRevision: b.stateRevision, moves: [] };
      const result = await db.query(
        `UPDATE lab.lobby SET simulation=$1, simulation_checksum=${checksum("$1")}, state_revision=state_revision+1
         WHERE id=$2 AND host_key=$3 AND plan=$4 AND state_revision=$5
           AND guest_key IS NOT NULL AND host_ready AND guest_ready AND lab.rail_log(id)='[]'::jsonb
           AND NOT safety_stopped AND simulation IS NULL AND simulation_checksum IS NULL AND expires_at > clock_timestamp()`,
        [log, id, key, b.plan, b.stateRevision]);
      if (result.rowCount) streams.changed(id);
      else {
        const room = await current(key);
        if (!room || room.id !== id || room.host_key !== key) return denied(reply);
        if (room.plan !== b.plan || room.simulation?.startRevision !== b.stateRevision ||
            room.safety_stopped || room.simulation.version !== mode || !(mode !== 1 ? verifiedRail(room) : verifiedJournal(room))) return unavailable(reply);
      }
      return { started: true };
    };
  }
  api.post("/rooms/:id/simulation/start", start(1));
  if (process.env.LAB_LOCAL_HTTP === "1") {
    api.post("/rooms/:id/rail/start", start(2));
    api.post("/rooms/:id/match/start", start(3));
    api.post("/rooms/:id/series/start", start(4));
    for (const [version, path] of [
      [2, "/rooms/:id/actions"], [3, "/rooms/:id/match/actions"], [4, "/rooms/:id/series/actions"]
    ] as const) {
      api.post<{Params: {id: string}}>(path, async (req, reply) => {
        const b = req.body;
        if (!exactBody(b, ["plan", "inning", "actionId", "ownRevision", "choiceId"]) ||
            b.inning !== 1 || typeof b.plan !== "string" || !uuid.test(b.plan) || !validCommand(b)) return invalid(reply);
        const key = identity(req);
        if (!key || !uuid.test(req.params.id)) return denied(reply);
        const status = await appendRail(db, roomColumns, key, req.params.id, b.plan, b, version);
        if (status === 403) return denied(reply);
        if (status === 409) return unavailable(reply);
        if (status === 201) streams.changed(req.params.id);
        return { accepted: true, actionId: b.actionId, ownRevision: b.ownRevision };
      });
    }
  }

  api.post<{Params: {id: string}}>("/rooms/:id/simulation/moves", async (req, reply) => {
    const b = req.body;
    if (!exactBody(b, ["plan", "inning", "actionId", "tick", "from", "to"]) ||
        b.inning !== 1 || typeof b.plan !== "string" || !uuid.test(b.plan) || !isMove(b)) return invalid(reply);
    const key = identity(req);
    if (!key) return denied(reply);
    // Compare the whole bounded journal, including a private pending move. If
    // another request won, recheck the receipt and role against the new state.
    for (let attempt = 0; attempt < 3; attempt++) {
      const room = await current(key);
      if (!room || room.id !== req.params.id) return denied(reply);
      const journal = verifiedJournal(room);
      if (!journal || room.plan !== b.plan || !room.guest_key) return unavailable(reply);
      const host = room.host_key === key;
      const action = submit(journal, host === room.host_runs ? "runner" : "hunter", b);
      if (!action) return unavailable(reply);
      const receipt = { accepted: true, actionId: b.actionId, tick: b.tick };
      if (action.duplicate) return receipt;
      if (room.safety_stopped) return unavailable(reply);
      const result = await db.query(
        `UPDATE lab.lobby SET simulation=$1, simulation_checksum=${checksum("$1")}, state_revision=state_revision+$2
         WHERE id=$3 AND ${host ? "host" : "guest"}_key=$4 AND plan=$5 AND simulation=$6 AND state_revision=$7 AND ${matches}
           AND NOT safety_stopped AND expires_at > clock_timestamp()`,
        [action.log, action.advanced ? 2 : 0, room.id, key, room.plan, journal, room.state_revision]);
      if (result.rowCount) {
        streams.changed(room.id);
        return receipt;
      }
    }
    return unavailable(reply);
  });

  // A stop is permanent for this plan. A retry after a lost response has
  // the same effect and requires the original membership, not a ready revision.
  api.post<{Params: {id: string}}>("/rooms/:id/stop", async (req, reply) => {
    const b = req.body;
    if (!exactBody(b, ["plan", "inning", "team"]) || b.inning !== 1 ||
        typeof b.plan !== "string" || !uuid.test(b.plan) ||
        (b.team !== "A" && b.team !== "B")) return invalid(reply);
    const key = identity(req);
    const id = req.params.id;
    if (!key || !uuid.test(id)) return denied(reply);
    const side = b.team === "A" ? "host" : "guest";
    const result = await db.query<Room>(
      `UPDATE lab.lobby SET safety_stopped=true, host_ready=false, guest_ready=false,
         state_revision=state_revision+CASE WHEN simulation IS NULL AND simulation_checksum IS NULL THEN 1 ELSE 2 END
       WHERE id=$1 AND ${side}_key=$2 AND plan=$3 AND guest_key IS NOT NULL
         AND NOT safety_stopped AND expires_at > clock_timestamp() RETURNING ${roomColumns}`,
      [id, key, b.plan]);
    if (result.rowCount) {
      streams.changed(id);
      return { room: roomView(result.rows[0], key) };
    }
    const room = await current(key);
    if (!room || room.id !== id || room[`${side}_key`] !== key) return denied(reply);
    if (room.plan !== b.plan || !room.safety_stopped) return unavailable(reply);
    return { room: roomView(room, key) };
  });

  api.post<{Params: {id: string}}>("/rooms/:id/leave", async (req, reply) => {
    if (!exactBody(req.body, [])) return invalid(reply);
    if (!uuid.test(req.params.id)) return denied(reply);
    const result = await db.query(
      `DELETE FROM lab.lobby WHERE id=$1 AND (host_key=$2 OR guest_key=$2)
       AND expires_at > clock_timestamp()`, [req.params.id, identity(req)]);
    if (!result.rowCount) return denied(reply);
    streams.changed(req.params.id);
    // The old cookie no longer authenticates. A delayed response must not clear a new session.
    return { room: null };
  });
}
