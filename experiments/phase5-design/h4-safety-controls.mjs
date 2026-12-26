// Separate development controls. Never count these as ordinary inventory cases.
import test from 'node:test';
import assert from 'node:assert/strict';
import {planGroups,settingsForCondition} from './phase5-b-pilot.mjs';
import {createBoardMatch} from '../../engine/phase4-baseline/board-match.mjs';
import {checkStop} from './h4-development-audit.mjs';

for(const teamCount of [2,3]){
  const g=planGroups().find(x=>x.profile==='reference'&&x.seed===100054&&x.teamCount===teamCount);
  for(const condition of g.conditions){
    const settings=settingsForCondition(g,condition);
    settings.starts.hunters[0]=settings.starts.runner;
    settings.researchLoop.predictionAuditMode=true;
    const run=createBoardMatch(settings);
    for(const [encounter,safetyAt] of [['verified',0],['verified',1],['unknown',1],['unknown',null]]){
      test([teamCount,condition.catalogueMode,condition.hunterMode,encounter,safetyAt??'cap'].join('/'),()=>{
        const options={teamCount,seed:g.seed,encounter,safetyAt,researchControls:g.controls};
        const {h4Trace,...plain}=run({...options,h4Trace:true});
        assert.deepEqual(plain,run(options),'trace changed output');
        const {result:r}=plain;
        const t=h4Trace[0],b=r.boardInnings[0],pending=encounter==='unknown';
        assert.equal(h4Trace.length,1);
        assert.equal(r.boardInnings.length,1);
        assert.deepEqual(t.records,b.records);
        // An unresolved report does not end play. Later separations and
        // renewed contacts can create additional unresolved reports.
        if(safetyAt===null)assert(t.records.length>=1);
        else assert.equal(t.records.length,safetyAt===0?0:1);
        for(const [j,record] of t.records.entries()){
          assert.equal(record.receiptSequence,j+1);
          assert.equal(record.receivedAt,record.occurredAt+1);
          assert.equal(record.payload.classification,pending?'hold':'eligible');
          assert(b.hunters.includes(record.ownerId));
          if(j)assert(record.occurredAt>t.records[j-1].occurredAt);
        }
        assert.deepEqual(b.events.filter(e=>e.kind==='synthetic-report'),t.records.map(r=>({
          at:r.occurredAt,kind:'synthetic-report',receipt:r.receivedAt,classification:r.payload.classification
        })));
        if(t.records.length){
          const [report]=t.records;
          assert.equal(report.payload.classification,pending?'hold':'eligible');
          assert.equal(report.occurredAt,t.start);
          assert.equal(report.receivedAt,t.start+1);
        }
        const stop=safetyAt===null?t.cap:t.start+safetyAt;
        assert.deepEqual(t.terminalEvent,{at:stop,kind:safetyAt===null?'cap':'safety'});
        assert.deepEqual(b.events.at(-1),t.terminalEvent);
        assert.equal(r.timeline.find(e=>e.kind==='stop').at,stop);
        checkStop(t);
        assert.deepEqual(t.generatedMissionRows,[]);
        assert.deepEqual(t.generatedNotices,[]);
        assert.deepEqual(b.mainNotices,[]);
        assert.deepEqual(b.hunterNotices,[]);
        if(safetyAt===null){
          assert.equal(b.researchProposalTrace.internalStatus,'continuity-unconfirmed');
          assert.equal(b.researchProposalTrace.proposal,null);
        }else assert.equal(b.researchProposalTrace,null);
        assert.equal(r.kind,'review-required');
        assert.equal(r.reason,pending?'unresolved-evidence':'safety');
        assert.deepEqual(r.innings,[]);
        assert.deepEqual(r.ledger.appliedEffects,[]);
        assert.equal(r.timeline.at(-1).kind,'settlement');
        assert.equal(r.timeline.at(-1).status,pending?'review-required':'exception');
        const changed=structuredClone(t);
        changed.decisions.push({at:stop});
        assert.throws(()=>checkStop(changed));
      });
    }
  }
}
