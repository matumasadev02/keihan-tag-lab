// Offline contract examples only. No HTTP listener, persisted data or player input.
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { loadGraph, validateGraph } from "../../scripts/validate-graph.mjs";
import { generatePeriodicSchedule } from "../../engine/routing/periodic-schedule.mjs";
import { createRoutingEngine } from "../../engine/routing/earliest-arrival.mjs";
import { createBoardActions } from "../../engine/phase4-baseline/board-actions.mjs";
import { createRailTransitions } from "../../engine/phase4-baseline/rail-transitions.mjs";
import { visitEvidence } from "../../engine/phase4-baseline/region-evidence.mjs";
import { projectMainNotice } from "../../engine/phase4-baseline/main-notice.mjs";
import { proposeVerifiedVisit } from "../phase5-missions/verified-m2-pipeline.mjs";
import { syntheticReport } from "../../engine/phase4-baseline/contract.mjs";
import { prepareStopInput } from "../phase4-baseline/stop-input/bridge.mjs";
import { adjudicateInning, comparePairs, emptyLedger, settleWithBC } from "../../engine/adjudication/adjudicate.mjs";
import { resultSlot } from "../../app/src/result-slot.ts";

const graph = loadGraph();
const hankyu = JSON.parse(readFileSync(new URL(
  "../../data/keihan-3way/hankyu-service-patterns.json", import.meta.url
), "utf8"));
const schedule = {
  horizon: 1200, firstDeparture: 0, lastDeparture: 1200, seed: 61007, dwellSeconds: 20,
  buffers: { initial: 0, walk: 120, samePlatform: 60, differentPlatform: 180 }
};
const { input, manifest } = generatePeriodicSchedule(graph, hankyu, schedule);
const board = { kind: "synthetic-board-input", input, competitionStations: input.stations };
const routes = createRoutingEngine(input);
const actions = createBoardActions(board);
const rail = createRailTransitions(input);
const origin = "jr_osaka";
const targets = ["jr_tenma", "jr_sakuranomiya"];
const inning = "web-fixture-1";
const runner = "A";
const hunters = ["B"];
const cap = 900;
const deadline = 570;
const slot = 600;
const depart = 174;
const settings = { inning, runner, hunters, s: 0, T: cap, hard: 3000 };

// Only public starting conditions are available to the selector.
function propose(stationIds, maxStates = 10000) {
  return proposeVerifiedVisit({
    board, start: 0, at: 0, deadline, cap, slot: 0, seed: 61008,
    method: "M2a", weights: [1, 1, 1], targetDifficulty: 500, initialStations: [origin],
    inningId: inning, runner, regions: { all: input.stations }, frames: [], pois: [],
    templates: [{ kind: "visit-any", id: "choice", stationIds }], waitSeconds: 60,
    maxStations: 59, eventMode: true, strictInterior: true, longVisitMode: true, maxStates
  });
}
const mission = propose(targets).publicOutput.proposal;
assert.ok(mission);
const candidates = actions.candidates({
  position: { mode: "station", stationId: origin, readyAt: 0 },
  context: { kind: "initial", arrivedAt: 0 }, at: depart, start: 0, cap, waitSeconds: 60
});

function evidence(position, at) {
  if (at <= 0 || at >= mission.deadline || !mission.stationIds.includes(position.stationId)) return null;
  return visitEvidence({ position, at, sampleAt: at, stationId: position.stationId,
    verified: true, runner, inning });
}

// The private choice selects a server-generated plan, not a travel fact.
function travel(destination) {
  const option = candidates.find(c => c.hint.destination === destination);
  const [first, ...rest] = option.plan;
  const start = { stationId: origin, readyAt: 0, at: depart, action: first };
  assert.equal(rail.board({ ...start, at: depart + 1 }).kind, "missed-transfer");
  let step = rail.board(start);
  assert.equal(step.kind, "committed");
  for (const action of rest) {
    const position = step.position;
    const at = position.arrivalAt;
    assert.equal(evidence(position, at), null);
    assert.equal(rail.arrive({ position, at: at - 1, action }).kind, "hold");
    step = rail.arrive({ position, at, action });
    assert.equal(step.kind, action.kind === "alight" ? "alighted" : "committed");
  }
  assert.equal(step.position.stationId, destination);
  assert.equal(step.position.readyAt, option.readyAt);
  assert.equal(evidence(step.position, deadline), null);
  return evidence(step.position, option.readyAt);
}

function configFor(proposal) {
  return {
    ...settings, W: 10, V: 5, now: 915, closedThrough: 910, systemActors: ["system"],
    mainPlan: proposal ? [{ id: "m1", start: 0, deadline: proposal.deadline }] : []
  };
}

function settle(raw, ledger = emptyLedger(), changes = {}, proposal = mission) {
  const config = { ...configFor(proposal), ...changes };
  const verdict = adjudicateInning(config, raw);
  if (verdict.kind !== "normal") {
    return { kind: verdict.kind, ledger, emitted: [] };
  }
  return settleWithBC({ match: "offline-bridge", revision: "r1", config, raw, ledger });
}

// Independent synthetic evidence available at the publication tick. Never read
// the later settlement to decide what could have been sent at this tick.
function compareNotice(status, receivedAt, { at = slot, through = at, stopped = false } = {}) {
  const config = { ...settings, approvedAttributes: [],
    main: { id: "m1", kind: mission.kind, condition: mission.stationIds.join("|"), deadline } };
  const events = [
    { inning, kind: "continuity", verified: true, through, receipt: through },
    { inning, kind: "result", verified: true, receipt: receivedAt, target: "m1",
      status, responsibility: "undetermined", attributes: [] }
  ];
  const frame = projectMainNotice(config, events, stopped ? [{ tick: at, receipt: at }] : [], at);
  const names = new Map([["achieved", "success"], ["failed", "failure"], ["pending", "pending"]]);
  const send = resultSlot(deadline, at);
  const decision = { now: at, stopped, endedAt: cap, continuity: { through, receivedAt: through },
    result: { value: names.get(status), confirmedAt: receivedAt } };
  const web = send(decision);
  assert.equal(send(decision), null);
  if (frame) {
    // Check the entire public frame, including unexpected private fields.
    assert.deepEqual(frame, {
      tick: at, publicPhase: "running", recipients: ["B"], safetyNotice: null,
      main: { id: "m1", kind: "visit-any", condition: [...targets].sort().join("|"), deadline },
      status: receivedAt <= at ? status : "pending", attributes: []
    });
  }
  assert.deepEqual(web, frame ? { status: names.get(frame.status) } : null);
  return web;
}

test("fixed graph and schedule reproduce both journeys, but a route is not evidence", () => {
  assert.deepEqual(validateGraph(graph), { stations: 59, railEdges: 122, walkEdges: 21, services: 21 });
  assert.equal(manifest.counts.directions, 42);
  assert.equal(manifest.counts.walkLinks, 42);
  assert.deepEqual(generatePeriodicSchedule(graph, hankyu, schedule).input, input);
  for (const [index, destination] of targets.entries()) {
    const route = routes.earliestArrival({ origin, destination, startTime: 0 });
    assert.equal(route.arrivalTime, [334, 454][index]);
    assert.equal(evidence(route, route.arrivalTime), null);
  }
  assert.equal(settle([]).result.main[0].result.status, "failed");
});

test("empty and budget-limited generation have the same public output and no obligation", () => {
  const empty = propose(["jr_kyoto"]);
  const limited = propose(targets, 1);
  assert.equal(empty.internalStatus, "no-verified-candidate");
  assert.equal(limited.internalStatus, "budget-exhausted");
  assert.deepEqual(empty.publicOutput, { at: 0, slot: 0, proposal: null });
  assert.deepEqual(limited.publicOutput, empty.publicOutput);
  assert.equal(empty.nextSeed, limited.nextSeed);
  for (const generation of [empty, limited]) {
    const result = settle([], emptyLedger(), {}, generation.publicOutput.proposal);
    assert.deepEqual(result.result.main, []);
    assert.deepEqual(result.emitted, []);
  }
});

test("alighting at either objective produces one identical hunter result", () => {
  assert.deepEqual(mission.stationIds, [...targets].sort());
  const notices = targets.map(destination => {
    const visit = travel(destination);
    assert.ok(visit);
    const notice = compareNotice("achieved", visit.receipt);
    const final = settle([visit]);
    assert.equal(final.result.main[0].result.status, "achieved");
    assert.deepEqual(final.result.captureTeams, []);
    return notice;
  });
  assert.deepEqual(notices, [{ status: "success" }, { status: "success" }]);
});

test("late result, missing continuity, stop and end have distinct delivery rules", () => {
  assert.deepEqual(compareNotice("failed", deadline), { status: "failure" });
  assert.deepEqual(compareNotice("achieved", slot + 1), { status: "pending" });
  assert.equal(compareNotice("achieved", 334, { through: slot - 1 }), null);
  assert.equal(compareNotice("achieved", 334, { stopped: true }), null);
  assert.equal(compareNotice("achieved", 334, { at: cap }), null);
});

test("only a normal settled inning has a base share, never a winner by itself", () => {
  const raw = [travel(targets[0])];
  const final = settle(raw);
  assert.equal(final.kind, "settled");
  assert.equal(final.result.reason, "cap");
  assert.deepEqual(final.result.score, { runner: "1/1", hunter: "0/1" });
  assert.equal(final.ledger.settlements.length, 1);
  assert.equal(comparePairs([{ ...final.result, inning, runner, hunter: "B", pairId: "p1" }], ["A", "B"]), null);
  const retry = settle(raw, final.ledger);
  assert.equal(retry.duplicate, true);
  assert.deepEqual(retry.emitted, []);
  assert.deepEqual(retry.ledger, final.ledger);
  for (const [result, expected] of [
    [settle([], final.ledger), "review-required"],
    [settle(raw, emptyLedger(), { now: 914 }), "pending"],
    [settle(raw, emptyLedger(), { stop: { kind: "safety", tick: cap } }), "exception"]
  ]) {
    assert.equal(result.kind, expected);
    assert.deepEqual(result.emitted, []);
    assert.equal(result.result, undefined);
  }
});

test("separate encounter evidence fixes the score clock, receipt fixes the stop clock", () => {
  // Distinct synthetic scenario. The railway journey is not a capture witness.
  const scope = { matchId: "offline-bridge", inningId: inning, teamIds: ["A", "B"], systemIds: ["system"] };
  const report = encounter => syntheticReport({
    ...scope, runner, hunter: "B", reportId: "capture-1", seq: 1, at: 360, delay: 5,
    witness: { stationId: origin, runner, hunter: "B", at: 360, facility: "permitted",
      encounter, location: "same", error: "bounded", communication: "available", verified: true }
  });
  const prepare = (record, safety = null) => prepareStopInput(scope, configFor(null), [record], safety);
  assert.equal(report("denied"), null);
  assert.equal(prepare(report("unknown")).kind, "review-required");
  const capture = report("verified");
  const { stop, raw } = prepare(capture);
  assert.deepEqual(stop, { kind: "capture", tick: 365 });
  const result = settle(raw, emptyLedger(), { stop }, null);
  assert.equal(result.result.L, 360);
  assert.deepEqual(result.result.score, { runner: "2/5", hunter: "3/5" });
  const safety = prepare(capture, 365);
  assert.deepEqual(safety.stop, { kind: "safety", tick: 365 });
  assert.equal(settle(safety.raw, emptyLedger(), { stop: safety.stop }, null).kind, "exception");
});
