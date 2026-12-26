import { createHash } from "node:crypto";
import type { Pool } from "pg";
import { edition, limit, replayRail } from "../../engine/routing/rail-replay.mjs";
import { clockEdition, replayClock } from "./rail-clock.js";
import { replaySeries, seriesEdition } from "./mission-series.js";
import type { Role } from "./simulation.js";
import type { Room } from "./lobby.js";

export type RailPlan = { version: 2 | 3 | 4; edition: string; startRevision: number; head: string };
type Command = { actionId: string; ownRevision: number; choiceId: number };
export type RailEntry = Command & { role: Role; seq: number };

export function validCommand(value: Record<string, unknown>): value is Record<string, unknown> & Command {
  return typeof value.actionId === "string" && /^[a-zA-Z0-9_-]{1,64}$/.test(value.actionId)
    && Number.isSafeInteger(value.ownRevision) && Number(value.ownRevision) >= 0
    && Number.isSafeInteger(value.choiceId) && Number(value.choiceId) >= 0;
}

// Hash fixed-order tuples, independent of PostgreSQL JSONB key ordering.
function head(entries: RailEntry[]) {
  return createHash("sha256").update(JSON.stringify(entries.map(e =>
    [e.role, e.ownRevision, e.actionId, e.choiceId]))).digest("hex");
}

export function railPlan(startRevision: number, version: RailPlan["version"] = 2): RailPlan {
  const source = version === 4 ? seriesEdition : version === 3 ? clockEdition : edition;
  return { version, startRevision, edition: source, head: head([]) };
}

export function verifiedRail(room: Room) {
  const plan = room.simulation;
  const entries = room.rail_log;
  if ((plan?.version !== 2 && plan?.version !== 3 && plan?.version !== 4) || !room.journal_ok || !room.guest_key ||
      !Number.isSafeInteger(plan.startRevision) || plan.startRevision < 0 ||
      !Array.isArray(entries) || entries.length > 2 * limit) return null;
  const completed = plan.version !== 2 ? entries.length - entries.length % 2 : 0;
  const expected = plan.startRevision + 1 + completed + (room.safety_stopped ? 2 : 0);
  if (!Number.isSafeInteger(expected) || String(expected) !== room.state_revision) return null;
  const ids: Record<Role, number[]> = { runner: [], hunter: [] };
  const seen = new Set<string>();
  for (const [seq, e] of entries.entries()) {
    if (!e || e.seq !== seq || (e.role !== "runner" && e.role !== "hunter") || !validCommand(e)
        || e.ownRevision !== ids[e.role].length || seen.has(e.role + ":" + e.actionId)) return null;
    seen.add(e.role + ":" + e.actionId);
    ids[e.role].push(e.choiceId);
  }
  if (head(entries) !== plan.head) return null;
  if (plan.version === 4) {
    const series = plan.edition === seriesEdition && replaySeries(entries, room.safety_stopped);
    return series ? { ...series, entries, plan } : null;
  }
  if (plan.version === 3) {
    const clock = plan.edition === clockEdition && replayClock(entries);
    return clock ? { ...clock, entries, plan } : null;
  }
  const runner = replayRail(plan.edition, ids.runner);
  const hunter = replayRail(plan.edition, ids.hunter);
  return runner && hunter ? { runner, hunter, entries, plan, notice: null } : null;
}

export function clockView(room: Room, role: Role) {
  if (room.safety_stopped) return { status: "stopped" } as const;
  const saved = verifiedRail(room);
  return saved?.notice ? saved[role] : { status: "unavailable" } as const;
}

export function railView(room: Room, role: Role) {
  if (room.safety_stopped) return { status: "stopped" } as const;
  return verifiedRail(room)?.[role] ?? { status: "unavailable" } as const;
}

// The short row lock serializes receipts and stop. Replay is bounded, with
// no route search, network calls or user-controlled clock while holding it.
export async function appendRail(db: Pool, columns: string, key: string, id: string, plan: string, cmd: Command, version: RailPlan["version"]) {
  const client = await db.connect();
  let committed = false;
  try {
    await client.query("BEGIN");
    const locked = await client.query(
      "SELECT id FROM lab.lobby WHERE id=$1 AND (host_key=$2 OR guest_key=$2) AND expires_at>clock_timestamp() FOR UPDATE",
      [id, key]);
    if (!locked.rowCount) return 403;
    // Read again under a fresh snapshot after a possible wait for another writer.
    const { rows: [room] } = await client.query<Room>(
      `SELECT ${columns} FROM lab.lobby WHERE id=$1 AND expires_at>clock_timestamp()`, [id]);
    if (!room) return 403;
    const saved = verifiedRail(room);
    if (!saved || room.plan !== plan || version !== saved.plan.version) return 409;
    const role = (room.host_key === key) === room.host_runs ? "runner" : "hunter";
    const { actionId, ownRevision, choiceId } = cmd;
    const prior = saved.entries.find(e => e.role === role && e.actionId === actionId);
    if (prior) return prior.ownRevision === ownRevision && prior.choiceId === choiceId ? 200 : 409;
    const state = saved[role];
    if (room.safety_stopped || state.ownRevision !== ownRevision || !state.choices[choiceId]) return 409;
    const next = { ...saved.plan, head: head([...saved.entries, { seq: saved.entries.length, role, actionId, ownRevision, choiceId }]) };
    await client.query(
      "INSERT INTO lab.rail_action(room,seq,side,revision,action_id,choice) VALUES($1,$2,$3,$4,$5,$6)",
      [id, saved.entries.length, role, ownRevision, actionId, choiceId]);
    const advance = version !== 2 && saved.entries.length % 2 === 1;
    const write = await client.query(
      `UPDATE lab.lobby SET simulation=$1, state_revision=state_revision+$3,
       simulation_checksum=lab.journal_checksum(id,plan,host_runs,host_key,guest_key,$1)
       WHERE id=$2 AND NOT safety_stopped AND expires_at>clock_timestamp()`, [next, id, advance ? 2 : 0]);
    if (!write.rowCount) return 409;
    await client.query("COMMIT");
    committed = true;
    return 201;
  } finally {
    try {
      if (!committed) await client.query("ROLLBACK");
      client.release();
    } catch {
      client.release(true);
    }
  }
}
