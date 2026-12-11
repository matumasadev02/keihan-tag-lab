import assert from 'node:assert/strict';
import {createBoardMatch} from '../../engine/phase4-baseline/board-match.mjs';
import {threeTeamSettings,runRailThreeTeam} from './rail-three-team.mjs';
let rail=0,captures=0,belief=0;
for(const encounter of ['denied','verified']){
 const r=runRailThreeTeam({encounter});
 assert.deepEqual(runRailThreeTeam({encounter}),r);
 for(const row of r.rows)for(const t of row.trials){
   const result=t.match.result;
   if(encounter==='denied')assert.equal(result.kind,'normal');
   if(t.achieved.state==='normal'){
     assert.equal(result.innings.length,3);
     assert.deepEqual([...result.history].sort(),['A','B','C']);
     assert.equal(result.ledger.settlements.length,3);
     captures+=t.captures.value;
     const runner={A:0n,B:0n,C:0n},hunter={A:0n,B:0n,C:0n};
     for(const i of result.innings){
       runner[i.runner]+=2n*BigInt(r.settings.K)*BigInt(i.L);
       const allocation=Object.values(i.allocation).reduce((s,v)=>s+BigInt(v),0n);
       assert.equal(allocation,i.reason==='capture'?2n*BigInt(r.settings.Q)*BigInt(i.T-i.L):0n);
       assert.equal(BigInt(i.allocation[i.runner]),0n);
       for(const h of i.hunters)hunter[h]+=BigInt(i.allocation[h]);
       for(const m of i.main)if(m.result?.status==='achieved')assert.ok(m.result.t>m.start&&m.result.t<m.deadline&&m.result.t<i.terminal);
     }
     for(const team of ['A','B','C']){assert.equal(BigInt(result.runnerTotals[team]),runner[team]);assert.equal(BigInt(result.hunterTotals[team]),hunter[team]);}
   }else assert.equal(t.survival.value,null);
   for(const i of result.boardInnings){
     assert.equal(i.hunters.length,2);assert.ok(!i.hunters.includes(i.runner));
     for(const x of i.researchActions){
       assert.ok(i.hunters.includes(x.team));
       assert.ok(i.events.some(e=>e.kind==='action'&&e.at===x.at&&e.team===x.team&&e.actionId===x.actionId));
       belief++;
     }
     for(const n of i.mainNotices){assert.deepEqual([...n.recipients].sort(),[...i.hunters].sort());assert.ok(n.tick<i.events.at(-1).at);}
     rail+=i.events.filter(e=>e.kind==='action'&&e.position.mode==='on-train').length;
   }
 }
 console.log('RAIL_THREE_TEAM_SUMMARY '+JSON.stringify({encounter,conditions:r.summaries.map(s=>({id:s.id,normalMatches:s.normalMatches,totals:s.totals,railActions:s.railActions,completePairs:s.paired.survival.completePairs,survivalDifference:s.paired.survival.meanDifference,nonnormal:s.nonnormal}))}));
}
assert.ok(rail>0&&captures>0&&belief>0);
const settings=threeTeamSettings(),scenario={teamCount:3,seed:42,encounter:'denied'};
const stop=createBoardMatch(settings)({...scenario,safetyAt:3}).result;
assert.equal(stop.kind,'review-required');assert.equal(stop.rankGroups,null);assert.equal(stop.ledger.settlements.length,0);
assert.equal(stop.boardInnings[0].researchProposalTrace,null);
assert.throws(()=>createBoardMatch({...settings,researchLoop:{...settings.researchLoop,allowThreeTeams:false}})(scenario),TypeError);
