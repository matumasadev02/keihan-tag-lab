import { resultSlot } from "./result-slot.js";

// Local fixture v1. Virtual ticks only. No GPS, wall-clock progression or capture.
const cap = 6;
const deadline = 3;
const publication = 4;
const stations = ["S0", "S1", "S2", "S3"] as const;
const destinations = ["S1", "S3"];
type Station = typeof stations[number];
export type Role = "runner" | "hunter";
export type Move = { tick: number; actionId: string; from: Station; to: Station };
type Entry = Move & { role: Role };
export type Journal = { version: 1; startRevision: number; moves: Entry[] };
type State = {
  tick: number;
  positions: Record<Role, Station>;
  pending: Entry | null;
  achievedAt: number | null;
  observation: { observedAt: number; publishedAt: number; zone: string } | null;
};

export function isMove(input: Record<string, unknown>): input is Record<string, unknown> & Move {
  return typeof input.actionId === "string" && /^[a-zA-Z0-9_-]{1,64}$/.test(input.actionId)
    && Number.isSafeInteger(input.tick) && (input.tick as number) >= 0
    && stations.some(s => s === input.from) && stations.some(s => s === input.to);
}

function allowed(state: State, role: Role, move: Move) {
  const distance = Math.abs(stations.indexOf(move.from) - stations.indexOf(move.to));
  return state.tick < cap && move.tick === state.tick && state.pending?.role !== role
    && state.positions[role] === move.from && distance !== 2; // wait, or one edge of the ring
}

// Replay at most 12 commands. Both choices take effect together. A lone command
// survives a process restart but cannot advance the clock or the opponent's view.
export function replay(log: Journal): State | null {
  if (log.version !== 1 || !Number.isSafeInteger(log.startRevision) || log.startRevision < 0 ||
      !Array.isArray(log.moves) || log.moves.length > 2 * cap) return null;
  const seen = new Set<string>();
  const state: State = {
    tick: 0, positions: { runner: "S0", hunter: "S2" },
    pending: null, achievedAt: null, observation: null
  };
  for (const entry of log.moves) {
    if (!entry || (entry.role !== "runner" && entry.role !== "hunter") ||
        !isMove(entry) || !allowed(state, entry.role, entry)) return null;
    const key = entry.role + ":" + entry.actionId;
    if (seen.has(key)) return null;
    seen.add(key);
    if (!state.pending) {
      state.pending = entry;
      continue;
    }
    state.positions[state.pending.role] = state.pending.to;
    state.positions[entry.role] = entry.to;
    state.pending = null;
    state.tick++;
    const atDestination = destinations.includes(state.positions.runner);
    if (state.tick < deadline && atDestination) state.achievedAt ??= state.tick;
    if (state.tick < cap && state.tick % 2 === 0) {
      state.observation = {
        observedAt: state.tick, publishedAt: state.tick,
        zone: ["S0", "S1"].includes(state.positions.runner) ? "north" : "south"
      };
    }
  }
  return state;
}

export function submit(log: Journal, role: Role, move: Move) {
  const state = replay(log);
  if (!state || !isMove(move)) return null;
  const prior = log.moves.find(m => m.role === role && m.actionId === move.actionId);
  if (prior) {
    return prior.tick === move.tick && prior.from === move.from && prior.to === move.to
      ? { log, duplicate: true, advanced: false } : null;
  }
  if (!allowed(state, role, move)) return null;
  const { actionId, tick, from, to } = move;
  return {
    log: { ...log, moves: [...log.moves, { actionId, tick, from, to, role }] },
    duplicate: false, advanced: state.pending !== null
  };
}

export function simulationView(log: Journal | null, role: Role, stopped: boolean) {
  const state = log && replay(log);
  if (!state) return { status: stopped ? "stopped" : "unavailable" } as const;
  const { tick, pending, achievedAt } = state;
  const status = stopped ? "stopped" : tick === cap ? "ended" : "running";
  return {
    status, tick, cap, station: state.positions[role],
    submitted: !stopped && pending?.role === role,
    mission: { destinations, deadline, publication },
    ...(role === "runner" ? {
      outcome: achievedAt !== null ? "success" : tick >= deadline ? "failure" : null
    } : { observation: state.observation })
  };
}

// Eligibility for a live transition only. Never attach this to the HTTP snapshot.
// Both commands for this tick are the entire evidence for the synthetic clock.
export function liveResult(log: Journal, previousTick: number | undefined) {
  if (previousTick === undefined || previousTick >= publication) return null;
  const state = replay(log);
  if (!state || state.tick !== publication) return null;
  return resultSlot(deadline, publication)({
    now: state.tick, stopped: false, endedAt: cap,
    continuity: { through: state.tick, receivedAt: state.tick },
    result: {
      value: state.achievedAt !== null ? "success" : "failure",
      confirmedAt: state.achievedAt ?? deadline
    }
  });
}
