// Deterministic, single-traveller rehearsal. No real-time or scoring authority.
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { loadGraph, validateGraph } from "../../scripts/validate-graph.mjs";
import { generatePeriodicSchedule } from "./periodic-schedule.mjs";
import { createBoardActions } from "../phase4-baseline/board-actions.mjs";
import { createRailTransitions } from "../phase4-baseline/rail-transitions.mjs";

const graph = loadGraph();
const patterns = JSON.parse(readFileSync(new URL(
  "../../data/keihan-3way/hankyu-service-patterns.json", import.meta.url), "utf8"));
if (validateGraph(graph).stations !== 59) throw new Error("unexpected board");
const settings = {
  horizon: 1200, firstDeparture: 0, lastDeparture: 1200, seed: 61007, dwellSeconds: 20,
  buffers: { initial: 0, walk: 120, samePlatform: 60, differentPlatform: 180 }
};
const { input } = generatePeriodicSchedule(graph, patterns, settings);
const actions = createBoardActions({ kind: "synthetic-board-input", input, competitionStations: input.stations });
const rail = createRailTransitions(input);
const origin = "jr_osaka";
const cap = 900;
const waitSeconds = 60;
export const limit = 64;
// Pin the timetable *and* the semantics of the code interpreting old choices.
const fingerprint = createHash("sha256").update(JSON.stringify({ graph, patterns, settings, input }));
for (const path of ["./rail-replay.mjs", "./periodic-schedule.mjs", "./earliest-arrival.mjs",
  "../phase4-baseline/board-actions.mjs", "../phase4-baseline/rail-transitions.mjs",
  "../phase4-baseline/contract.mjs", "../../scripts/validate-graph.mjs"]) {
  fingerprint.update(readFileSync(new URL(path, import.meta.url)));
}
export const edition = "rail-1-" + fingerprint.digest("hex");

function atStation(stationId, at, context) {
  return { at, context, position: { mode: "station", stationId, readyAt: at }, remaining: [] };
}

function choices(state) {
  if (state.at >= cap) return [];
  // The only possible transition in transit is the next scheduled arrival.
  if (state.remaining.length) {
    return [{ kind: "advance", stationId: state.position.toStationId, readyAt: state.position.arrivalAt }];
  }
  return actions.candidates({ ...state, start: 0, cap, waitSeconds }).map(option => ({
    ...option, kind: option.plan[0]?.kind ?? "wait"
  }));
}

function step(state, choice) {
  const { at, position } = state;
  if (choice.kind === "wait") return { ...state, at: choice.readyAt };
  if (choice.kind === "walk") {
    return atStation(choice.stationId, choice.readyAt, { kind: "walk", arrivedAt: choice.readyAt });
  }
  if (choice.kind === "board") {
    const [action, ...remaining] = choice.plan;
    const boarded = rail.board({ ...position, at, action });
    if (boarded.kind !== "committed") return null;
    return { at, position: boarded.position, remaining };
  }
  const [action, ...remaining] = state.remaining;
  const arrived = rail.arrive({ position, at: position.arrivalAt, action });
  if (arrived.kind === "alighted" && remaining.length === 0) {
    return atStation(arrived.position.stationId, position.arrivalAt, arrived.context);
  }
  if (arrived.kind !== "committed" || !remaining.length) return null;
  return { at: position.arrivalAt, position: arrived.position, remaining };
}

// IDs are indices scoped to a pinned edition and a single private revision.
// Reserve enough operations for the entire train journey before boarding.
function available(state, revision) {
  if (revision >= limit) return [];
  return choices(state).filter(c => c.kind !== "board" || revision + c.plan.length <= limit);
}

export function replayRail(version, ids) {
  if (version !== edition || !Array.isArray(ids) || ids.length > limit) return null;
  let state = atStation(origin, 0, { kind: "initial", arrivedAt: 0 });
  for (const [i, id] of ids.entries()) {
    if (!Number.isSafeInteger(id) || id < 0) return null;
    const option = available(state, i)[id];
    if (!option || !(state = step(state, option))) return null;
  }
  const options = available(state, ids.length);
  return {
    status: options.length ? "running" : "ended",
    ownRevision: ids.length, at: state.at, position: { ...state.position },
    choices: options.map(({ kind, stationId, readyAt }, choiceId) => ({
      choiceId, kind, stationId, readyAt
    }))
  };
}
