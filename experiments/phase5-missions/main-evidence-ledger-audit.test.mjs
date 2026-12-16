import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyLedger,correct} from '../../engine/adjudication/adjudicate.mjs';
import {savePreparedNormal} from '../../engine/phase4-baseline/clocked-pair.mjs';
import {fixedFixtureSchedule,projectFixtureSchedule} from './main-multiple-slots.mjs';
import {auditFixtureEvidenceLedger} from './main-evidence-ledger-audit.mjs';

const match='audit-fixture',inning='i1',revision='r1';
function fixture(hunters){
 const clock={inning,s:0,T:16,hard:30,hunters};
 const timing={offset:0,period:4,duration:4};
 const schedule=fixedFixtureSchedule({clock,timing});
 const events=schedule.map(({at})=>({inning,kind:'continuity',verified:true,through:at,receipt:at}));
 const outputs=schedule.map(s=>({slot:s.slot,at:s.at,proposal:s.slot===1?null:
   {templateId:'v',kind:'visit-any',stationIds:['a'],deadline:s.deadline}}));
 const projected=projectFixtureSchedule({clock,timing,now:16,outputs,noticeTicks:[],events,publicStops:[]});
 const config={...clock,runner:'A',systemActors:['S'],W:1,V:1,now:18,closedThrough:17,mainPlan:projected.mainPlan};
 const raw=[{gate:true,inning,id:'e1',seq:1,tick:2,receipt:2,resolvedAt:2,
   verdict:'verified',kind:'main-achieve',target:'fixture-main-0',actor:'A'}];
 const source=savePreparedNormal({match,revision,config,raw,ledger:emptyLedger()});
 assert.equal(source.kind,'settled');
 assert.equal(source.proof,'direct');
 assert.deepEqual(source.result.main.map(m=>[m.id,m.result.status]),[['fixture-main-0','achieved'],['fixture-main-2','failed']]);
 // Explicit synthetic receipt times; not inferred from ledger availability.
 const outcomes=source.result.main.map(m=>({inning,target:m.id,id:'outcome-'+m.id,
   status:m.result.status,cause:m.result.cause,endedAt:m.result.t,resolvedAt:m.result.t+1,
   receipt:m.result.t+2,verified:true}));
 const attributions=[{inning,target:'fixture-main-2',outcomeId:'outcome-fixture-main-2',
   responsibility:'non-player',resolvedAt:14,receipt:15,verified:true}];
 return {match,inning,revision,source,ledger:source.ledger,mainPlan:projected.mainPlan,outcomes,attributions,asOf:18};
}

for(const hunters of [['B'],['B','C']]){
 test('actual fixed-slot settlement and evidence audit '+(hunters.length+1)+' teams',()=>{
   const f=fixture(hunters),snapshot=structuredClone(f);
   const result=auditFixtureEvidenceLedger(f);
   assert.equal(result.kind,'offline-audited');
   assert.equal(result.authorization,false);
   assert.deepEqual(result.records,[
     {id:'fixture-main-0',status:'achieved',ledgerResponsibility:'undetermined',evidenceResponsibility:'undetermined'},
     {id:'fixture-main-2',status:'failed',ledgerResponsibility:'undetermined',evidenceResponsibility:'non-player'}
   ]);
   assert.deepEqual(f,snapshot);
   assert.deepEqual(auditFixtureEvidenceLedger({...f,outcomes:[...f.outcomes,{...f.outcomes[0],receipt:17}]}),result);
 });
}

test('unissued, mismatched and missing result evidence does not pass audit',()=>{
 const f=fixture(['B']);
 const audit=overrides=>auditFixtureEvidenceLedger({...f,...overrides});
 assert.equal(audit({outcomes:f.outcomes.slice(0,1)}).reason,'missing-or-conflicting-result');
 assert.equal(audit({outcomes:[...f.outcomes,{...f.outcomes[0],target:'fixture-main-1'}]}).reason,'unissued-or-unended-result');
 assert.equal(audit({outcomes:f.outcomes.map(x=>({...x,cause:'other'}))}).reason,'outcome-mismatch');
 assert.equal(audit({outcomes:f.outcomes.map(x=>({...x,receipt:19}))}).reason,'missing-or-conflicting-result');
 assert.equal(audit({mainPlan:f.mainPlan.slice(0,1)}).reason,'plan-mismatch');
 assert.equal(audit({asOf:15}).reason,'not-final-audit');
 assert.equal(audit({revision:'r2'}).reason,'settlement-mismatch');
 assert.equal(audit({ledger:{...f.ledger,appliedEffects:[]}}).reason,'effect-mismatch');
 const ledger=correct(f.ledger,{match,inning,revision:'r2',supersedes:revision,
   reason:'review',evidenceRef:'fixture',proposedResult:f.source.result});
 assert.equal(audit({ledger}).reason,'correction-pending');
});

test('P3: contradictory classified responsibility and invalid lifecycle fail closed',()=>{
 // Synthetic inconsistent records only: the real D020 fixture does not
 // currently classify main responsibility. Change both copies to reach
 // the deeper audit checks rather than settlement-mismatch.
 const f=fixture(['B']);
 const conflicting=structuredClone(f);
 for(const result of [conflicting.source.result,conflicting.ledger.settlements[0].payload.result]){
   result.main.find(m=>m.id==='fixture-main-2').result.attribution='player';
 }
 const effect=conflicting.ledger.settlements[0].payload.effects.find(e=>e.payload.entity==='fixture-main-2');
 effect.payload.attribution='player';
 assert.equal(auditFixtureEvidenceLedger(conflicting).reason,'responsibility-conflict');
 const wrongPhase=structuredClone(f);
 for(const result of [wrongPhase.source.result,wrongPhase.ledger.settlements[0].payload.result]){
   result.main.find(m=>m.id==='fixture-main-0').phase='active';
 }
 assert.equal(auditFixtureEvidenceLedger(wrongPhase).reason,'lifecycle-mismatch');
 assert.equal(auditFixtureEvidenceLedger(f).kind,'offline-audited');
});
