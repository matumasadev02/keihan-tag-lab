# E1: finite timetable earliest arrival (prototype; #38)

This is a deterministic research primitive, not an adopted game rule, a live journey planner, a safety guarantee or a cost/capture/observation engine. Contract: [PR #42 scope](../../research/2026-12-02-routing-engine-scope.md). E1a supports initial station starts; E1b adds explicit noninitial Off, onboard dwell/running and mid-walk starts. Inputs represent hypothetical authoritative states, never GPS-derived facts. [E2 generates shared synthetic periodic trips](periodic-schedule.md); E3 compares 59 stations. No production graph or decisions changed.

## API

```js
import {createRoutingEngine} from "./engine/routing/earliest-arrival.mjs";
const engine = createRoutingEngine({
  horizon: 600, stations: ["A", "B"],
  buffers: {initial: 0, walk: 20, samePlatform: 30, differentPlatform: 90},
  trips: [{tripId: "t1", serviceId: "s1", stops: [
    {stationId:"A", platformId:"p", arrival:0, departure:60, canBoard:true, canAlight:true},
    {stationId:"B", platformId:"p", arrival:180, departure:180, canBoard:false, canAlight:true}
  ]}], walks: []
});
const result = engine.earliestArrival({origin:"A", destination:"B", startTime:0, deadline:180});
// arrivalTime: 180, elapsedSeconds: 180
```

Times/durations in nonnegative safe integer seconds; closed [0,horizon], deadline defaults to horizon. Directed walks are {linkId,fromStationId,toStationId,duration}, positive duration; add explicit reverse link for bidirectionality. Platform IDs are local to station. Trip IDs and link IDs are unique within each collection; serviceId identifies groups, never a continuation. At least two distinct stops per trip, arrival<=departure<next.arrival. Last stop cannot board even if canBoard=true. Boarding requires buffer before departure; same-vehicle dwell is included without new waiting. Off states have initial, walk or alight/platform context, not previous trip ID. Can alight only at permitted arrival. Origin=destination means 0 elapsed. Optional maxWalkStreak (number of consecutive directed walk links) and maxWalkTotal (cumulative walking seconds) are nonnegative integers or null/omitted (unlimited). Only boarding resets streak, total persists. Waiting never resets counters. Invalid input/query throws TypeError; valid but unreachable returns null. Input snapshot copied; no shared mutable query state.

## Algorithm and results

Heap sorted by time, with deterministic ties based on sorted trip/link IDs and insertion sequence. Off key is station/context/platform; On key is trip/stop. For each key, discard labels weakly dominated in time and enabled counters (including equal labels); retain nondominated ones. Earlier labels can wait and reproduce later options under fixed buffers, monotonic upper caps and no other history constraints. On times fixed by stop. Predecessor fields retained for reconstruction even if label made inactive. Board transitions directly to next arrival, continue and walk strictly advance time; only alight is zero-time and there is no zero-time reverse. Finite horizon and positive duration bound paths. No claim of secondary optimum (least transfers/walking) among tied earliest arrivals. Departures are indexed per station but scanned; production-size performance not evaluated yet.

Result: arrivalTime, elapsedSeconds, actions (board/continue/alight/walk, exact stop indices and times), metrics (waitSeconds includes requiredBufferSeconds; rideSeconds includes dwell; walkSeconds; boardings; transfers = max(0,boardings-1), including boarding after walks), expandedLabels. Buffer is a subset of wait, not extra time. Journey is an internal result, not a public/other-team observation.

## Verification

`node --test tests/routing-earliest-arrival.test.mjs` or existing `node --test tests/*.test.mjs`. 32 explicit fixtures including PR #30's 14 cases (seconds used as abstract units), independent finite enumeration of whole board-to-alight rides with exact-state dedup and no Pareto pruning, 12 seeded small networks × 16 ordered pairs (including same origin/destination) × 4 start times × 4 walking limit settings = 3072 comparisons. Each non-null itinerary is independently replayed; reversed input arrays must return exactly equal results. Additional tests reject malformed records and queries, verify snapshot isolation and safe-integer boundary. Fixed LCG seed 0x197e38. Same JS functions executed in tool environment before submission: 32 fixtures and 3072 comparisons passed, 1910 reachable. Actual Node CLI and full CI are checked separately. Independent reviewer required. E2/E3, real timetable, physical stop/exit validation, resource, observation and safety remain outside this PR.

## E1b: explicit start-state contract

Instead of `origin`, provide exactly one `start` object. Every explicit start includes nonnegative safe integers walkStreak (number of consecutive walk links, same unit as maxWalkStreak) and walkTotal (cumulative walking seconds since scenario time zero, same unit as maxWalkTotal). Historical total cannot exceed startTime; it counts already elapsed walking, not future walking. The history is subject to necessary clock bounds, not a proof of a feasible past itinerary. Invalid shapes/time/history throw TypeError, valid states incompatible with caps or deadlines return null (not a safety or escape guarantee).

| mode | fields besides history | interpretation |
|---|---|---|
| off | stationId, context {kind: initial/walk/alight, arrivedAt, platformId only for alight} | ready buffer measured from arrivedAt; already elapsed waiting is credited, never counted in suffix |
| on-stop | tripId, stopIndex | startTime in [arrival,departure]; immediate alight if permitted, or continuation; streak zero; total <= startTime |
| on-segment | tripId, stopIndex (departed stop) | departure <= startTime < next arrival; committed to next event, no immediate alight; total <= departure |
| walk | linkId, remaining | committed directed link; 0 < remaining <= duration; streak includes current link, total includes duration-remaining; only remaining time added |

For on-segment, walking after departure cannot contribute to history: walkTotal <= departure is checked before cap/deadline reachability (equality is valid; excess is TypeError). For on-stop, a boardable stop may allow boarding during dwell, so arrival is not a universal historical upper bound; walkTotal <= startTime remains the general necessary bound for this mode. The API does not reconstruct prior boarding times, past paths or feasibility. At exact departure, on-stop is pre-departure and on-segment is post-departure; explicit mode chooses event ordering in this model, not a game-event ruling (#20). A walk with remaining=0 is represented by Off with walk context. No teleport, reversal mid-link, or implicit boarding. Walk history and cap checks are separate from suffix metrics. An explicit initial context requires zero history; walk arrival requires positive streak; alight requires streak zero and nonempty platformId. Prior context is supplied, not verified against actual trip history. The root's earlier arrivedAt is never used for another state; its credit is safe for dominance because no generated label can precede the root time, and it has at least as much elapsed buffer as any later same-context label. No time-dependent or expiring buffers.

New actions resume-ride/resume-walk include remaining movement only, not a fresh boarding or walk count. finalWalkStreak/finalWalkTotal include supplied history. Existing metrics measure the returned suffix; requiredBufferSeconds excludes prior elapsed buffer, and transfers counts new boardings after an initial onboard leg (for Off starts only boardings in suffix count, since prior trips may be unknown). Alight is the only zero-duration transition, including an explicit on-stop alight at query time; all other in-search transitions remain unchanged. Current route safety, real-world permission, observation and resources are outside this API.

P3 from PR #43: dense-array validation at all collection levels, serviceId validation in journey replay, query normalization separated from search and heap/front logic expanded. E1b tests use independent whole-ride enumeration and suffix replay over 3,000 queries, with full-result equality on reversed station/trip/walk arrays. Additional tests cover the running history departure bound, equality, invalid history before reachability checks and the distinction between dwell and running. `node --test tests/routing-start-state.test.mjs`. Legacy 37 tests retained; full CI and independent review required. E2 and E3 are separate PRs.
