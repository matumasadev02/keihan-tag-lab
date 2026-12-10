import assert from 'node:assert/strict';
import {loadBoardInput} from '../../../engine/phase4-baseline/board-input.mjs';
import {createBoardActions} from '../../../engine/phase4-baseline/board-actions.mjs';
import {createP02} from '../../../engine/phase4-baseline/p02-policy.mjs';
import {createP03Runner} from './runner-policy.mjs';
import {clock,competitionStations,scheduleOptions,starts,syntheticRegionConfig} from '../board-match/run.mjs';

const board=loadBoardInput({scheduleOptions,competitionStations});
const actions=createBoardActions(board);
const regions=syntheticRegionConfig.regions;
const maxAgeSeconds=syntheticRegionConfig.maxAgeSeconds;
const p03=createP03Runner(board.input,regions,{maxAgeSeconds});
const p02=createP02(board.input,regions);

// Decision ticks (> maxAgeSeconds so stale timestamps remain non-negative) across 3 stations on the 59-station board.
const sampleStations=['jr_takatsuki','jr_kyoto','hk_awaji'];
const sampleTicks=[600,1200,2450];
let totalChecks=0;

for(const stationId of sampleStations){
  for(const at of sampleTicks){
    const cap=at+clock.T;
    const opts=actions.candidates({
      position:{mode:'station',stationId,readyAt:at},
      context:{kind:'initial',arrivedAt:at},
      at,start:at,cap,waitSeconds:clock.waitSeconds
    });
    assert.ok(opts.length>=2,`expected >=2 candidates at ${stationId}@${at}`);
    const actionHints=opts.map(o=>o.hint);
    const estimates=opts.map(o=>({actionId:o.hint.actionId,stationId:o.stationId,readyAt:o.readyAt}));
    const validIds=new Set(actionHints.map(h=>h.actionId));
    const baseView={
      teamId:'A',role:'runner',at,
      ownPosition:{mode:'station',stationId,readyAt:at},
      publishedLocations:[],actionHints
    };

    for(const teamCount of [2,3]){
      const seed=42+teamCount*100+at;
      const fallback=p02.choose(baseView,estimates,seed);
      assert.ok(validIds.has(fallback.actionId));

      // 1. Missing publishedLocations -> identical to P02 baseline.
      assert.deepEqual(p03.choose(baseView,estimates,seed),fallback);
      totalChecks++;

      // 2. Self-team observation only -> ignored, identical to P02.
      assert.deepEqual(p03.choose({...baseView,publishedLocations:[
        {teamId:'A',stationId,observedAt:at-30,receivedAt:at}
      ]},estimates,seed),fallback);
      totalChecks++;

      // 3. Stale observation (at - observedAt > maxAgeSeconds) -> identical to P02.
      assert.deepEqual(p03.choose({...baseView,publishedLocations:[
        {teamId:'B',stationId:starts.hunters[0],observedAt:at-maxAgeSeconds-1,receivedAt:at}
      ]},estimates,seed),fallback);
      totalChecks++;

      // 4. Conflicting same-timestamp observations for a hunter -> ignored, identical to P02.
      assert.deepEqual(p03.choose({...baseView,publishedLocations:[
        {teamId:'B',stationId:starts.hunters[0],observedAt:at-30,receivedAt:at},
        {teamId:'B',stationId:starts.hunters[1],observedAt:at-30,receivedAt:at}
      ]},estimates,seed),fallback);
      totalChecks++;

      // 5. Permitted synthetic observations (2-team: 1 hunter; 3-team: 2 hunters).
      const hunterObs=teamCount===2
        ?[{teamId:'B',stationId:starts.hunters[0],observedAt:at-30,receivedAt:at}]
        :[
          {teamId:'B',stationId:starts.hunters[0],observedAt:at-30,receivedAt:at},
          {teamId:'C',stationId:starts.hunters[1],observedAt:at-60,receivedAt:at}
        ];
      const view={...baseView,publishedLocations:hunterObs};
      const chosen=p03.choose(view,estimates,seed);
      assert.ok(validIds.has(chosen.actionId));
      assert.equal(chosen.rng,fallback.rng);
      // Determinism
      assert.deepEqual(p03.choose(view,estimates,seed),chosen);
      totalChecks++;

      // 6. Secret-state invariance & input-order invariance (hidden fields, reversed observations & estimates).
      const mutatedView={
        ...view,
        hidden:{secretHunterRoute:['jr_osaka','jr_kyoto'],runnerHistory:[stationId],internalFlag:true},
        publishedLocations:[...hunterObs].reverse()
      };
      const reversedEstimates=[...estimates].reverse();
      assert.deepEqual(p03.choose(mutatedView,reversedEstimates,seed),chosen);
      totalChecks++;

      // 7. 3-team partial missing (only 1 of 2 hunters observed) -> uses observed hunter safely.
      if(teamCount===3){
        const partial=p03.choose({...baseView,publishedLocations:[hunterObs[0]]},estimates,seed);
        assert.ok(validIds.has(partial.actionId));
        assert.equal(partial.rng,fallback.rng);
        // Secret-state invariance under partial missing
        assert.deepEqual(p03.choose({
          ...baseView,
          publishedLocations:[hunterObs[0]],
          hidden:{missingHunterActualStation:'jr_takatsuki',secret:1}
        },reversedEstimates,seed),partial);
        totalChecks++;
      }
    }
  }
}

// 8. Boundary rejections on 59-station board.
const opts=actions.candidates({
  position:{mode:'station',stationId:'jr_takatsuki',readyAt:600},
  context:{kind:'initial',arrivedAt:600},
  at:600,start:600,cap:600+clock.T,waitSeconds:clock.waitSeconds
});
const validView={
  teamId:'A',role:'runner',at:600,
  ownPosition:{mode:'station',stationId:'jr_takatsuki',readyAt:600},
  publishedLocations:[{teamId:'B',stationId:'jr_kyoto',observedAt:570,receivedAt:600}],
  actionHints:opts.map(o=>o.hint)
};
const validEst=opts.map(o=>({actionId:o.hint.actionId,stationId:o.stationId,readyAt:o.readyAt}));

assert.throws(()=>p03.choose({...validView,publishedLocations:[{teamId:'B',stationId:'jr_kyoto',observedAt:570,receivedAt:601}]},validEst,42),TypeError);
assert.throws(()=>p03.choose({...validView,publishedLocations:[{teamId:'B',stationId:'unknown_station',observedAt:570,receivedAt:600}]},validEst,42),TypeError);
assert.throws(()=>p03.choose({...validView,role:'hunter'},validEst,42),TypeError);
assert.throws(()=>p03.choose(validView,[...validEst.slice(0,-1),{...validEst.at(-1),stationId:'unknown_station'}],42),TypeError);
totalChecks+=4;

console.log(JSON.stringify({
  stations:sampleStations.length,
  ticks:sampleTicks.length,
  teamCounts:[2,3],
  checks:totalChecks,
  passed:totalChecks
}));
