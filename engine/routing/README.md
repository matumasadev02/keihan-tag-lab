# E1: finite timetable earliest arrival (prototype; #38)

This is a deterministic research primitive, not an adopted game rule, a live journey planner, a safety guarantee or a cost/capture/observation engine. Contract: [PR #42 scope](../../research/2026-12-02-routing-engine-scope.md). E1a implements station-start searches only. Onboard / mid-walk starts and noninitial Off contexts are deliberately rejected (unknown query fields); E1b under #38 must implement and test them before E1 completion. E2 generates common periodic trips; E3 compares 59 stations. No production graph or decisions changed.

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

Times/durations in nonnegative safe integer seconds; closed [0,horizon], deadline defaults to horizon. Directed walks are {linkId,fromStationId,toStationId,duration}, positive duration; add explicit reverse link for bidirectionality. Platform IDs are local to station. Trip IDs and link IDs are unique within each collection; serviceId identifies groups, never a continuation. At least two distinct stops per trip, arrival<=departure<next.arrival. Last stop cannot board even if canBoard=true. Boarding requires buffer before departure; same-vehicle dwell is included without new waiting. Off states have initial, walk or alight/platform context, not previous trip ID. Can alight only at permitted arrival. Origin=destination means 0 elapsed. Optional maxWalkStreak and maxWalkTotal (seconds) are nonnegative integers or null/omitted (unlimited). Only boarding resets streak, total persists. Waiting never resets counters. Invalid input/query throws TypeError; valid but unreachable returns null. Input snapshot copied; no shared mutable query state.

## Algorithm and results

Heap sorted by time, with deterministic ties based on sorted trip/link IDs and insertion sequence. Off key is station/context/platform; On key is trip/stop. For each key, discard labels weakly dominated in time and enabled counters (including equal labels); retain nondominated ones. Earlier labels can wait and reproduce later options under fixed buffers, monotonic upper caps and no other history constraints. On times fixed by stop. Predecessor fields retained for reconstruction even if label made inactive. Board transitions directly to next arrival, continue and walk strictly advance time; only alight is zero-time and there is no zero-time reverse. Finite horizon and positive duration bound paths. No claim of secondary optimum (least transfers/walking) among tied earliest arrivals. Departures are indexed per station but scanned; production-size performance not evaluated yet.

Result: arrivalTime, elapsedSeconds, actions (board/continue/alight/walk, exact stop indices and times), metrics (waitSeconds includes requiredBufferSeconds; rideSeconds includes dwell; walkSeconds; boardings; transfers = max(0,boardings-1), including boarding after walks), expandedLabels. Buffer is a subset of wait, not extra time. Journey is an internal result, not a public/other-team observation.

## Verification

`node --test tests/routing-earliest-arrival.test.mjs` or existing `node --test tests/*.test.mjs`. 32 explicit fixtures including PR #30's 14 cases (seconds used as abstract units), independent finite enumeration of whole board-to-alight rides with exact-state dedup and no Pareto pruning, 12 seeded small networks × 16 ordered pairs (including same origin/destination) × 4 start times × 4 walking limit settings = 3072 comparisons. Each non-null itinerary is independently replayed; reversed input arrays must return exactly equal results. Additional tests reject malformed records/queries and unsupported initial modes, verify snapshot isolation and safe-integer boundary. Fixed LCG seed 0x197e38. Same JS functions executed in tool environment before submission: 32 fixtures and 3072 comparisons passed, 1910 reachable. Actual Node CLI and full CI are checked separately. Independent reviewer required. E1b, real timetable, physical stop/exit validation, resource, observation and safety remain outside this PR.
