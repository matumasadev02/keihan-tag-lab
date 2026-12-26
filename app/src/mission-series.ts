// Local trial only. Reuse the v3 movement rules, never its single mission.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { clockEdition, replayClock, schedule } from "./rail-clock.js";
import { resultSlot } from "./result-slot.js";
import type { RailEntry } from "./rail.js";
import type { Role } from "./simulation.js";

type Movement = NonNullable<ReturnType<typeof replayClock>>["runner"];
type Node = Pick<Movement, "at" | "position" | "choices"> & { children: Node[]; hold: number };
type Slot = { id: number; start: number; deadline: number; publication: number; destinations: string[] };
type Status = "active" | "unissued" | "success" | "failure" | "interrupted";
const cap = 900;
const layers = new Map<number, Node[]>();
let count = 0;

// Enumerate public prefixes once, before any room exists. Mirroring a route
// only supplies the second input to the clock. Movement is independent.
function build(log: RailEntry[]): Node {
  const state = replayClock(log);
  if (!state || ++count > 4096) throw new Error("unsupported series fixture");
  const { at, position, choices, ownRevision } = state.runner;
  const hold = choices.findIndex(c => c.kind === "wait" || c.kind === "continue");
  const children = choices.map(({ choiceId }) => {
    const step = { choiceId, ownRevision, actionId: String(ownRevision) };
    return build([...log, { ...step, role: "runner", seq: log.length },
      { ...step, role: "hunter", seq: log.length + 1 }]);
  });
  const node = { at, position, choices, children, hold };
  if (!layers.has(at)) layers.set(at, []);
  layers.get(at)!.push(node);
  return node;
}
const root = build([]);

function station(node: Node) {
  const p = node.position;
  return node.hold >= 0 && (p.mode === "station" || p.mode === "transfer") ? p.stationId : undefined;
}

function generate(start: number, deadline: number): string[] {
  if (start === 0) {
    // The origin is common. Verify both members of the fixed opening template.
    const targets = ["jr_shinosaka", "jr_tenma"];
    const reachable = new Set(schedule.filter(t => start < t && t < deadline)
      .flatMap(t => layers.get(t)!.map(station)));
    return targets.every(id => reachable.has(id)) ? targets : [];
  }
  // A single conservative policy for all possible positions at issue:
  // wait or finish transit, then check in at the first stationary tick.
  const destinations = new Set<string>();
  for (const prefix of layers.get(start)!) {
    let node: Node | undefined = prefix.children[prefix.hold];
    while (node && node.at < deadline && !station(node)) node = node.children[node.hold];
    if (!node || node.at >= deadline || !station(node)) return [];
    destinations.add(station(node)!);
  }
  return [...destinations].sort();
}

// Durations are explicit. Never shorten a late mission to fit the inning.
export function compileSeries(period: number, windows: [duration: number, publication: number][]) {
  const slots: Slot[] = [];
  if (!Number.isSafeInteger(period) || period <= 0) throw new RangeError("invalid period");
  for (const [index, [duration, publication]] of windows.entries()) {
    const start = index * period, deadline = start + duration;
    if (!Number.isSafeInteger(duration) || duration <= 0 || duration > period) throw new RangeError("invalid duration");
    if (deadline > cap) continue;
    if (![start, deadline, publication].every(t => schedule.includes(t)) || publication < deadline ||
        slots.some(slot => slot.publication === publication)) throw new RangeError("invalid clock slot");
    slots.push({ id: index + 1, start, deadline, publication, destinations: generate(start, deadline) });
  }
  return slots;
}
const plan = compileSeries(360, [[360, 393], [360, 753], [180, 900]]);
export const seriesEdition = createHash("sha256").update(clockEdition)
  .update(readFileSync(new URL("./mission-series.js", import.meta.url)))
  .update(JSON.stringify(plan)).digest("hex");

// The journal contains choices only. Rebuild outcomes from completed pairs.
// A pending check-in neither advances time nor confirms an achievement.
export function replaySeries(entries: RailEntry[], stopped = false, slots = plan) {
  if (entries.length > 2 * (schedule.length - 1)) return null;
  const cursors = { runner: root, hunter: root };
  const history: { id: number; status: Status }[] = [];
  const achieved = new Map<number, number>();
  const round = Math.floor(entries.length / 2);
  let mission: Slot | null = null;
  let check = false;
  for (let t = 0; t <= round; t++) {
    const now = schedule[t], stop = stopped && t === round;
    if (mission && now >= mission.deadline) {
      const last = history.at(-1)!;
      if (last.status === "active") last.status = stop ? "interrupted" : "failure";
      mission = null;
    }
    const slot = slots.find(s => s.start === now);
    if (slot && !stop && now < cap) {
      mission = slot.destinations.length ? slot : null;
      history.push({ id: slot.id, status: mission ? "active" : "unissued" });
    }
    const runner = cursors.runner;
    const id = station(runner);
    check = !!(id && mission && now > mission.start && !achieved.has(mission.id) && mission.destinations.includes(id));
    const a = entries[t * 2], b = entries[t * 2 + 1];
    if (!a) break;
    const valid = (e: RailEntry) => (e.role === "runner" || e.role === "hunter") && e.ownRevision === t &&
      Number.isSafeInteger(e.choiceId) && e.choiceId >= 0 &&
      e.choiceId < cursors[e.role].choices.length + Number(e.role === "runner" && check);
    if (!valid(a)) return null;
    if (!b) break;
    if (a.role === b.role || !valid(b)) return null;
    const choice = (a.role === "runner" ? a : b).choiceId;
    if (mission && choice === runner.choices.length) {
      achieved.set(mission.id, now);
      history.at(-1)!.status = "success";
      cursors.runner = runner.children[runner.hold];
    } else {
      cursors.runner = runner.children[choice];
    }
    cursors.hunter = cursors.hunter.children[(a.role === "hunter" ? a : b).choiceId];
  }
  // A private receipt may already exist at the instant of a stop. Validate
  // it against the pre-stop choices without applying its effect.
  if (stopped && mission) {
    const last = history.at(-1)!;
    if (last.status === "active") last.status = "interrupted";
    mission = null;
  }
  const at = schedule[round];
  function view(role: Role) {
    const node = cursors[role];
    const submitted = entries[round * 2]?.role === role;
    const choices = [...node.choices];
    if (role === "runner" && check) {
      choices.push({ kind: "check-in", choiceId: choices.length, readyAt: schedule[round + 1] });
    }
    return {
      status: stopped ? "stopped" : at === cap ? "ended" : "running", at, cap, ownRevision: round,
      submitted, position: { ...node.position }, choices: submitted || stopped ? [] : choices,
      mission: mission && { ...mission, destinations: [...mission.destinations] },
      ...(role === "runner" ? { history } : {})
    };
  }
  function notice(previous?: number) {
    if (previous === undefined || previous >= at || stopped || at >= cap) return null;
    const slot = slots.find(s => s.publication === at);
    if (!slot || !slot.destinations.length) return null;
    const success = achieved.get(slot.id);
    return resultSlot(slot.deadline, at)({
      now: at, stopped, endedAt: cap, continuity: { through: at, receivedAt: at },
      result: { value: success === undefined ? "failure" : "success", confirmedAt: success ?? slot.deadline }
    });
  }
  return { runner: view("runner"), hunter: view("hunter"), notice };
}
