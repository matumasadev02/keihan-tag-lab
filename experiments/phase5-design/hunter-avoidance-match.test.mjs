import assert from 'node:assert/strict';
import {createBoardMatch} from '../../engine/phase4-baseline/board-match.mjs';
import {railSettings} from './rail-four-condition.mjs';
import {pairedSummary} from './paired-summary.mjs';
import {matchMetricRow} from './expanded-visit-report.mjs';
const base=railSettings(),seeds=[100045,100046,100047,100048];
const cfg={...base.researchLoop,missionMode:'M2a',hunterMode:'belief'};
const control=createBoardMatch({...base,researchLoop:{...cfg,runnerMode:'lookahead'}});
const settings={...base,researchLoop:{...cfg,runnerMode:'avoidance',hunterPublicMode:'synthetic-regions-v1'}};
const run=createBoardMatch(settings);
let selected=0,active=0,frames=0;
const summaries=[];
for(const encounter of ['denied','verified']){
 const settingsForEncounter={...base,facilities:encounter==='verified'?[...base.board.competitionStations]:[]};
 const rows=['lookahead','avoidance'].map(runnerMode=>{
   const r=createBoardMatch({...settingsForEncounter,researchLoop:{...cfg,runnerMode,...(runnerMode==='avoidance'?{hunterPublicMode:'synthetic-regions-v1'}:{})}});
   return seeds.map(seed=>{
     const scenario={teamCount:2,seed,encounter},key=JSON.stringify(scenario),match=r(scenario),result=match.result;
     assert.deepEqual(r(scenario),match);
     if(encounter==='denied')assert.equal(result.kind,'normal');
     const normal=result.kind==='normal'&&!result.timeline.some(e=>e.kind==='settlement'&&e.status==='exception');
     const metric=fn=>matchMetricRow({key,result,value:normal?fn(result.innings):null});
     for(const i of result.boardInnings){
       if(runnerMode==='lookahead'){assert.ok(!Object.hasOwn(i,'hunterNotices'));continue;}
       for(const n of i.hunterNotices){
         assert.equal(n.recipientTeamId,i.runner);assert.equal(n.inningId,i.inning);assert.ok(i.hunters.includes(n.frame.teamId));
         assert.ok(base.regionConfig.publicationOffsets.includes(n.frame.slot-i.start));assert.ok(n.frame.slot<i.events.at(-1).at);
         assert.deepEqual(Object.keys(n.frame).sort(),['observedAt','region','slot','teamId']);
         frames++;
       }
       for(const a of i.runnerAvoidanceActions){
         assert.equal(a.team,i.runner);assert.ok(a.allowedIds.includes(a.actionId));assert.ok(i.events.some(e=>e.kind==='action'&&e.at===a.at&&e.team===a.team&&e.actionId===a.actionId));
         if(a.reason==='public-hunter-avoidance'){assert.ok(i.hunterNotices.some(n=>n.frame.slot<=a.at&&n.frame.region!==null));selected++;if(a.missionActive)active++;}
       }
     }
     return {achieved:metric(is=>is.reduce((s,i)=>s+i.main.filter(m=>m.result?.status==='achieved').length,0)),survival:metric(is=>is.reduce((s,i)=>s+i.L,0))};
   });
 });
 summaries.push({encounter,achieved:pairedSummary(rows[0].map(x=>x.achieved),rows[1].map(x=>x.achieved)),survival:pairedSummary(rows[0].map(x=>x.survival),rows[1].map(x=>x.survival))});
}
assert.ok(frames>0&&selected>0);
const scenario={teamCount:2,seed:100045,encounter:'denied'};
const missing=createBoardMatch({...settings,regionConfig:{...settings.regionConfig,missingOffsets:settings.regionConfig.publicationOffsets}})(scenario).result;
assert.ok(missing.boardInnings.every(i=>i.hunterNotices.every(n=>n.frame.region===null)&&i.runnerAvoidanceActions.every(a=>a.reason==='no-verified-hunter-publication')));
const stop=run({...scenario,safetyAt:3}).result;
assert.equal(stop.kind,'review-required');assert.equal(stop.boardInnings[0].hunterNotices.length,0);
assert.throws(()=>createBoardMatch({...settings,researchLoop:{...settings.researchLoop,eventMode:true}}),TypeError);
assert.throws(()=>createBoardMatch({...settings,researchLoop:{...settings.researchLoop,hunterPublicMode:'off'}}),TypeError);
assert.ok(!Object.hasOwn(control(scenario).result.boardInnings[0],'hunterNotices'));
console.log('HUNTER_AVOIDANCE_MATCH '+JSON.stringify({frames,selected,active,summaries:summaries.map(s=>({encounter:s.encounter,pairs:s.achieved.completePairs,achievementDifference:s.achieved.meanDifference,survivalDifference:s.survival.meanDifference}))}));
