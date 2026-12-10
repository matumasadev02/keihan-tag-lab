import assert from 'node:assert/strict';
import {createBoardMatch} from '../../../engine/phase4-baseline/board-match.mjs';
import {loadBoardInput} from '../../../engine/phase4-baseline/board-input.mjs';
import {recordFreeMoves} from '../../../engine/phase4-baseline/mission-rows.mjs';
import {clock,scheduleOptions,competitionStations,starts,facilities} from './run.mjs';

const board=loadBoardInput({scheduleOptions,competitionStations});
const run=createBoardMatch({board,clock,starts,facilities,K:8,Q:16});
for(const teamCount of [2,3]){
  const input={teamCount,seed:42,encounter:'denied'};
  for(const scenario of [input,{...input,safetyAt:60},{...input,readiness:Array(teamCount).fill(false)},{...input,readiness:[true,...Array(teamCount-1).fill(false)]}]){
    const match=run(scenario),r=match.result;
    assert.equal(match.manifest.movementAuditVersion,1);
    const expected=r.boardInnings.flatMap(inn=>inn.events.flatMap((e,index)=>e.kind==='action'&&['walking','on-train'].includes(e.position?.mode)?
      [{id:JSON.stringify(['board-p01',inn.inning,index]),team:e.team,at:e.at,mode:e.position.mode,charge:0}]:[]));
    assert.deepEqual(r.resourceLedger,expected);
    assert.equal(new Set(expected.map(x=>x.id)).size,expected.length);
    for(const inn of r.boardInnings){
      assert.deepEqual(recordFreeMoves(r.resourceLedger,{match:'board-p01',inning:inn.inning,events:inn.events}),{kind:'recorded',ledger:r.resourceLedger});
    }
    assert.deepEqual(run(scenario),match);
    if(scenario.safetyAt!==undefined){assert.equal(r.kind,'review-required');assert.equal(r.innings.length,0);}
    if(scenario.readiness){assert.equal(r.kind,'blocked');assert.equal(r.boardInnings.length,scenario.readiness[0]?1:0);}
    if(scenario===input){assert.equal(r.kind,'normal');assert.ok(expected.length>0);}
    if(r.kind!=='normal')assert.equal(teamCount===2?r.winner:r.rankGroups,null);
  }
}
console.log('59-station zero-charge movement ledger, replay and held boundary checks passed');
