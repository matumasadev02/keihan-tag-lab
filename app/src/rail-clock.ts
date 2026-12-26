// A bounded rehearsal on the public Osaka fixture, independent of wall time.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { edition, limit, replayRail } from "../../engine/routing/rail-replay.mjs";
import { resultSlot } from "./result-slot.js";
import type { RailEntry } from "./rail.js";
import type { Role } from "./simulation.js";

type Rail = NonNullable<ReturnType<typeof replayRail>>;
type Node = { rail: Rail; children: Node[] };
type Cursor = { node: Node; walkFrom?: string; transferUntil: number };
const deadline = 570;
const publication = 600;
const cap = 900;
const times = new Set([0, deadline, publication, cap]);
let nodes = 0;

// Build once from every legal prefix. The shared clock must not depend on
// which branch either player actually chooses. Never search inside a DB lock.
function build(ids: number[]): Node {
  const rail = replayRail(edition, ids);
  if (!rail || ++nodes > 512) throw new Error("unsupported clock fixture");
  if (rail.choices.length > 1) times.add(rail.at);
  const children = rail.choices.map(choice => {
    if (choice.kind === "advance" || choice.kind === "walk") times.add(choice.readyAt);
    return build([...ids, choice.choiceId]);
  });
  return { rail, children };
}
const root = build([]);
export const schedule = Object.freeze([...times].sort((a, b) => a - b));
if (schedule.length - 1 > limit || schedule.at(-1) !== cap) throw new Error("clock exceeds journal");

// One public visit-any template. Find the first departure from the origin
// with two distinct verified alighting options strictly inside the window.
export function generateVisit(before: number) {
  let node: Node | undefined = root;
  while (node && node.rail.at < before) {
    const destinations = new Set<string>();
    for (const choice of node.rail.choices) {
      if (choice.kind !== "board") continue;
      let end = node.children[choice.choiceId];
      while (end.rail.position.mode === "on-train") end = end.children[0];
      if (end.rail.at > 0 && end.rail.at < before && end.rail.position.stationId === choice.stationId) {
        destinations.add(choice.stationId);
      }
    }
    if (destinations.size >= 2) {
      return { destinations: [...destinations].sort().slice(0, 2), deadline: before, publication };
    }
    const wait: number = node.rail.choices.findIndex(c => c.kind === "wait");
    node = wait >= 0 ? node.children[wait] : undefined;
  }
  return null;
}
const mission = generateVisit(deadline);
export const clockEdition = createHash("sha256").update(edition)
  .update(readFileSync(new URL("./rail-clock.js", import.meta.url)))
  .update(JSON.stringify({ schedule, mission })).digest("hex");

function choices(cursor: Cursor, at: number, next: number) {
  const { rail } = cursor.node;
  if (at === cap) return [];
  if (rail.at === at && rail.position.mode === "station") return rail.choices;
  return [{ choiceId: 0, kind: "continue", readyAt: next }];
}

function position({ node: { rail }, walkFrom, transferUntil }: Cursor, at: number) {
  const p = rail.position;
  if (p.mode === "on-train") return { ...p };
  if (walkFrom) return { mode: "walking", fromStationId: walkFrom, toStationId: p.stationId, arrivalAt: rail.at };
  if (at < transferUntil) return { mode: "transfer", stationId: p.stationId, earliestBoardAt: transferUntil };
  return { mode: "station", stationId: p.stationId };
}

function advance(cursor: Cursor, at: number, next: number, id: number) {
  const rail = cursor.node.rail;
  if (rail.at === at && rail.position.mode === "station") {
    if (rail.choices[id].kind === "walk") cursor.walkFrom = rail.position.stationId;
    cursor.node = cursor.node.children[id];
  }
  // Crossing an omitted boundary is permitted only for a forced wait.
  while (cursor.node.rail.at < next && !cursor.walkFrom) {
    const { rail, children } = cursor.node;
    if (rail.position.mode === "on-train") {
      if (rail.position.arrivalAt > next) break;
      if (rail.position.arrivalAt !== next) throw new Error("skipped arrival");
      cursor.node = children[0];
      if (cursor.node.rail.position.mode === "station") {
        cursor.transferUntil = next + 60; // same-platform minimum; engine checks the actual platform
        return cursor.node.rail.position.stationId;
      }
    } else {
      if (children.length !== 1 || rail.choices[0].kind !== "wait") throw new Error("skipped decision");
      cursor.node = children[0];
    }
  }
  if (cursor.walkFrom && cursor.node.rail.at === next) {
    delete cursor.walkFrom;
    cursor.transferUntil = next + 120;
  }
  return null;
}

// The caller has verified the edition, receipt identities, ordering and digest.
export function replayClock(entries: RailEntry[]) {
  const runner: Cursor = { node: root, transferUntil: 0 };
  const hunter: Cursor = { node: root, transferUntil: 0 };
  let achieved: number | null = null;
  const round = Math.floor(entries.length / 2);
  if (entries.length > 2 * (schedule.length - 1)) return null;
  for (let i = 0; i < entries.length; i += 2) {
    const a = entries[i], b = entries[i + 1];
    const t = i / 2, at = schedule[t], next = schedule[t + 1];
    const valid = (e: RailEntry) => e.ownRevision === t && Number.isSafeInteger(e.choiceId)
      && e.choiceId >= 0 && !!choices(e.role === "runner" ? runner : hunter, at, next)[e.choiceId];
    if (!valid(a)) return null;
    if (!b) break;
    if (a.role === b.role || !valid(b)) return null;
    const station = advance(runner, at, next, (a.role === "runner" ? a : b).choiceId);
    advance(hunter, at, next, (a.role === "hunter" ? a : b).choiceId);
    if (station && mission && next > 0 && next < mission.deadline && mission.destinations.includes(station)) {
      achieved ??= next;
    }
  }
  const at = schedule[round];
  const pending = entries[round * 2]?.role;
  const outcome = !mission ? null : achieved !== null ? "success" : at >= deadline ? "failure" : null;
  function view(role: Role) {
    const cursor = role === "runner" ? runner : hunter;
    return {
      status: at === cap ? "ended" : "running", at, cap, ownRevision: round,
      submitted: pending === role, position: position(cursor, at),
      choices: pending === role ? [] : choices(cursor, at, schedule[round + 1]),
      mission, ...(role === "runner" ? { outcome } : {})
    };
  }
  function notice(previous?: number) {
    if (!mission || previous === undefined || previous >= publication || at !== publication) return null;
    return resultSlot(deadline, publication)({
      now: at, stopped: false, endedAt: cap,
      continuity: { through: at, receivedAt: at },
      result: outcome ? { value: outcome, confirmedAt: achieved ?? deadline } : null
    });
  }
  return { runner: view("runner"), hunter: view("hunter"), notice };
}
