import assert from 'node:assert/strict';
import {createBoardMatch} from '../../engine/phase4-baseline/board-match.mjs';
import {first59Settings} from './first-59-integrated.mjs';
const {p,base,researchLoop}=first59Settings();
const summaries=[];
for(const teamCount of [2,3]){
 const settings={...base,regionConfig:{...base.regionConfig,publicationOffsets:[60,300,900,1680,1740],observationDelaySeconds:0},
 researchLoop:{...researchLoop,issueOffset:60,deadlineOffset:90,noticeOffset:120,allowThreeTeams:teamCount===3,runnerMode:'avoidance',hunterPublicMode:'synthetic-event-regions-v1'}};
 const run=createBoardMatch(settings),scenario={...p.scenario,teamCount};
 const r=run(scenario).result;
 assert.equal(r.kind,'normal');assert.equal(r.innings.length,teamCount);assert.equal(r.ledger.settlements.length,teamCount);
 assert.equal(new Set(r.innings.map(i=>i.runner)).size,teamCount);
 let frames=0,selected=0,fallback=0;
 for(const i of r.boardInnings){
   assert.equal(i.hunters.length,teamCount-1);
   for(const n of i.hunterNotices){
     assert.equal(n.recipientTeamId,i.runner);assert.equal(n.inningId,i.inning);assert.ok(i.hunters.includes(n.frame.teamId));
     assert.deepEqual(Object.keys(n.frame).sort(),['observedAt','region','slot','teamId']);
     frames++;
   }
   for(const a of i.runnerAvoidanceActions){
     assert.ok(a.allowedIds.includes(a.actionId));assert.equal(a.team,i.runner);
     assert.ok(i.events.some(e=>e.kind==='action'&&e.at===a.at&&e.team===a.team&&e.actionId===a.actionId));
     if(a.reason==='public-hunter-avoidance'){assert.ok(i.hunterNotices.some(n=>n.frame.slot<=a.at&&n.frame.region!==null));selected++;}else fallback++;
   }
 }
 if(teamCount===3)for(const i of r.innings){
   const allocation=Object.values(i.allocation).reduce((s,v)=>s+BigInt(v),0n);
   assert.equal(allocation,0n);
 }
 const stop=run({...scenario,safetyAt:60}).result;
 assert.equal(stop.kind,'review-required');assert.equal(stop.ledger.settlements.length,0);assert.equal(stop.boardInnings[0].hunterNotices.length,0);
 summaries.push({teamCount,innings:r.innings.length,frames,selected,fallback,issued:r.innings.reduce((s,i)=>s+i.main.length,0),achieved:r.innings.reduce((s,i)=>s+i.main.filter(m=>m.result?.status==='achieved').length,0)});
}
console.log('EVENT_THREE_AVOIDANCE '+JSON.stringify(summaries));
