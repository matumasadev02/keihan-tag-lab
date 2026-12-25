// Fixed 59-station development controls. Never run reserved groups.
import assert from 'node:assert/strict';
import test from 'node:test';
import {createBoardMatch} from '../../engine/phase4-baseline/board-match.mjs';
import {linked59Settings} from './linked-sub-59.mjs';
import {checkStop} from './h4-development-audit.mjs';

function run(teamCount,linked,encounter='denied',safetyAt=null){
  const s=linked59Settings(teamCount,linked);
  // Guarantee one opening report in the stop controls.
  if(encounter!=='denied')s.starts.hunters[0]=s.starts.runner;
  return createBoardMatch(s)({teamCount,seed:100054,encounter,safetyAt,h4Trace:true});
}

function compare(a,b){
  const hunters=t=>t.decisions.filter(d=>d.team!==t.runner);
  for(const k of ['inning','start','runner','terminalEvent','regionNotices','mainNotices'])
    assert.deepEqual(b[k],a[k],k);
  assert.deepEqual(hunters(b),hunters(a),'hunter decisions');
}

for(const n of [2,3]){
  test('linked sub contrast '+n,t=>{
    const a=run(n,false),b=run(n,true);
    for(const m of [a,b]){
      assert.equal(m.result.kind,'normal');
      for(const rows of [m.result.innings,m.result.boardInnings,m.h4Trace])
        assert.deepEqual(rows.map(x=>x.inning),Array.from({length:n},(_,i)=>'i'+(i+1)));
    }
    let exposed=0,after=0;
    for(const [i,right] of b.h4Trace.entries()){
      const left=a.h4Trace[i],board=b.result.boardInnings[i];
      assert.deepEqual(a.result.innings[i].sub,[]);
      assert.deepEqual(a.result.boardInnings[i].linkedSubPrivateOffers??[],[]);
      assert.deepEqual(board.researchProposalTraces,a.result.boardInnings[i].researchProposalTraces);
      for(const m of [a,b]){
        const trace=m.h4Trace[i],row=m.result.boardInnings[i];
        for(const k of ['regionNotices','mainNotices'])assert.deepEqual(trace[k],row[k]);
        checkStop(trace,m.result.innings[i]);
      }
      compare(left,right);
      const offers=board.linkedSubPrivateOffers;
      if(!offers.length)continue;
      assert(offers.some(o=>b.result.innings[i].sub.some(s=>s.id===o.generation&&s.parent===o.parent&&s.result?.status==='achieved')));
      const decisions=right.decisions.filter(d=>d.team!==right.runner&&d.at>right.start+offers[0].offeredAt);
      assert(decisions.length);
      exposed++;
      after+=decisions.length;
      const changed=structuredClone(right);
      changed.decisions[right.decisions.indexOf(decisions[0])].input.privateOffer=true;
      assert.throws(()=>compare(left,changed),/hunter decisions/);
    }
    t.diagnostic(JSON.stringify({innings:n,withOffer:exposed,hunterDecisionsAfterOffer:after}));
    assert(exposed>0,'no private contrast');
  });

  for(const encounter of ['unknown','verified'])for(const safetyAt of [null,1]){
    test([n,encounter,safetyAt===null?'no safety':'simultaneous safety'].join(' '),()=>{
      const {result:r,h4Trace}=run(n,false,encounter,safetyAt);
      const t=h4Trace[0],b=r.boardInnings[0],hold=encounter==='unknown';
      const report=t.records[0];
      assert.equal(report.occurredAt,t.start);
      assert.equal(report.receivedAt,t.start+1);
      assert.equal(report.payload.classification,hold?'hold':'eligible');
      assert.deepEqual(t.records,b.records);
      assert.deepEqual(t.terminalEvent,b.events.at(-1));
      assert.equal(t.safetyTick,safetyAt===null?null:t.start+1);
      assert.equal(t.terminalEvent.kind,safetyAt!==null?'safety':hold?'cap':'capture-receipt');
      assert.equal(t.terminalEvent.at,hold&&safetyAt===null?t.cap:t.start+1);
      checkStop(t,r.innings[0]);
      assert.deepEqual(b.mainNotices,[]);
      assert.deepEqual(t.mainNotices,[]);
      if(hold&&safetyAt===null){
        const slots=b.researchProposalTraces.map(({slot,at,internalStatus,proposal})=>
          [slot,at,internalStatus,proposal]);
        assert.deepEqual(slots,[
          [0,1,'continuity-unconfirmed',null],
          [1,601,'continuity-unconfirmed',null]
        ]);
      }
      if(!hold&&safetyAt===null){
        assert.equal(r.kind,'normal');
        assert.equal(r.innings[0].reason,'capture');
        return;
      }
      assert.equal(r.kind,'review-required');
      assert.equal(r.reason,hold?'unresolved-evidence':'safety');
      assert.equal(h4Trace.length,1);
      assert.equal(r.boardInnings.length,1);
      assert.deepEqual(r.innings,[]);
      assert.deepEqual(r.ledger.appliedEffects,[]);
      assert.equal(r.timeline.at(-1).kind,'settlement');
      assert.equal(r.timeline.at(-1).status,hold?'review-required':'exception');
      const late=structuredClone(t);
      late.mainNotices.push({tick:t.terminalEvent.at});
      assert.throws(()=>checkStop(late),assert.AssertionError);
    });
  }
}
