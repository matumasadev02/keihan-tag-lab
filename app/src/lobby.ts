import { createHash, randomBytes, randomInt, randomUUID } from "node:crypto";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { Pool } from "pg";

const lifetime = 3600;
const cookie = "keihan_session";
const digest = (token: string) => createHash("sha256").update(token).digest("hex");
const randomToken = () => randomBytes(32).toString("hex");
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
type Room = {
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

function view(room: Room, key: string) {
  const host = room.host_key === key;
  const paired = room.guest_key !== null;
  return {
    id: room.id,
    plan: room.plan,
    inning: 1,
    expiresAt: room.expires_at,
    invitation: host ? room.invitation : null,
    paired,
    team: host ? "A" : "B",
    role: paired ? (host === room.host_runs ? "runner" : "hunter") : null,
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
  const attempts = new Map<string, number>();
  let reset = Date.now() + 60000;
  const invalid = (reply: FastifyReply) => reply.code(400).send({ error: "invalid" });
  const denied = (reply: FastifyReply) => reply.code(403).send({ error: "denied" });
  const unavailable = (reply: FastifyReply) => reply.code(409).send({ error: "unavailable" });

  api.addHook("onRequest", async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    if (process.env.LAB_LOCAL_HTTP === "1" &&
        !/^(?:localhost|127\.0\.0\.1)(?::[0-9]+)?$/.test(req.headers.host ?? "")) return denied(reply);
    if (req.method === "GET") return;
    // The client always uses same-origin JSON requests. No CORS grants.
    const origin = req.headers.origin;
    if (req.headers["x-lab-request"] !== "1" ||
        (origin && origin !== `${req.protocol}://${req.headers.host}`) ||
        req.headers["content-type"] !== "application/json") return denied(reply);
  });
  api.setErrorHandler((error: {statusCode?: number}, _req, reply) => {
    if (error.statusCode && error.statusCode < 500) return invalid(reply);
    return reply.code(503).send({ error: "unavailable" });
  });

  async function current(key: string | null) {
    if (!key) return;
    const result = await db.query<Room>(
      "SELECT * FROM lab.lobby WHERE (host_key=$1 OR guest_key=$1) AND expires_at > clock_timestamp()", [key]);
    return result.rows[0];
  }
  api.get("/session", async req => {
    const key = identity(req);
    const room = await current(key);
    return { room: room && key ? view(room, key) : null };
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
        `UPDATE lab.lobby SET invitation=NULL, guest_key=$1, plan=$3, host_revision=host_revision+1
         WHERE invitation=$2 AND guest_key IS NULL AND expires_at > clock_timestamp() RETURNING *`,
        [key, invite, randomUUID()]);
      room = result.rows[0];
    } else {
      await db.query("DELETE FROM lab.lobby WHERE expires_at <= clock_timestamp()");
      for (let i = 0; i < 3 && !room; i++) {
        const result = await db.query<Room>(
          `INSERT INTO lab.lobby (id, invitation, host_key, host_runs, plan, expires_at)
           VALUES ($1,$2,$3,$4,$5,clock_timestamp()+$6*interval '1 second')
           ON CONFLICT (invitation) DO NOTHING RETURNING *`,
          [randomUUID(), randomBytes(4).toString("hex").toUpperCase(), key, randomInt(2) === 0,
            randomUUID(), lifetime]);
        room = result.rows[0];
      }
    }
    if (!room) return unavailable(reply);
    setSession(reply, token);
    return reply.code(201).send({ room: view(room, key) });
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
      `UPDATE lab.lobby SET ${side}_ready=$1, ${side}_revision=${side}_revision+1
       WHERE id=$2 AND ${side}_key=$3 AND plan=$4 AND ${side}_revision=$5
         AND guest_key IS NOT NULL AND expires_at > clock_timestamp() RETURNING *`,
      [b.ready, room.id, key, b.plan, b.revision]);
    return result.rows[0] ? { room: view(result.rows[0], key) } : unavailable(reply);
  });

  api.post<{Params: {id: string}}>("/rooms/:id/leave", async (req, reply) => {
    if (!exactBody(req.body, [])) return invalid(reply);
    if (!uuid.test(req.params.id)) return denied(reply);
    const result = await db.query(
      `DELETE FROM lab.lobby WHERE id=$1 AND (host_key=$2 OR guest_key=$2)
       AND expires_at > clock_timestamp()`, [req.params.id, identity(req)]);
    if (!result.rowCount) return denied(reply);
    // The old cookie no longer authenticates. A delayed response must not clear a new session.
    return { room: null };
  });
}
