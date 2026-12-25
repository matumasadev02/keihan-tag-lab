// Development-only paired histories. No reserved group or evaluation input.
import assert from 'node:assert/strict';
import {isDeepStrictEqual as same} from 'node:util';
import test from 'node:test';
import {createBoardMatch} from '../../engine/phase4-baseline/board-match.mjs';
import {conditions,planGroups,settingsForCondition} from './phase5-b-pilot.mjs';
import {startPairs} from './ordinary-public-positive-pairs.mjs';
import {auditTrace} from './h4-development-audit.mjs';

import {createBoardActions} from '../../engine/phase4-baseline/board-actions.mjs';

function checkBelief(trace,s,enabled){
  const actions=createBoardActions(s.board);
  let choices=0,forecasts=0;
  for(const inning of trace)for(const d of inning.decisions){
    if(!enabled||d.team===inning.runner){
      assert(!Object.hasOwn(d,'beliefAudit'));
      continue;
    }
    const {start,cap,runner}=inning;
    const {at,context}=d;
    // Independently reconstruct the absolute-clock history of this 59-station fixture.
    const history=inning.regionNotices.filter(f=>f.slot<=at).map(f=>{
      assert.equal(f.teamId,runner);
      assert(f.slot>=start);
      if(f.region===null){
        assert.equal(f.observedAt,null);
        return {observedAt:f.slot,publishedAt:f.slot,stations:null};
      }
      assert(Number.isSafeInteger(f.observedAt)&&f.observedAt>=start&&f.observedAt<=f.slot);
      return {observedAt:f.observedAt,publishedAt:f.slot,stations:[...s.regionConfig.regions[f.region]].sort()};
    });
    assert.deepEqual(d.beliefAudit?.choices,[{at,history}],'Belief input');
    choices++;
    const rows=actions.candidates({at,start,cap,context,position:d.input.ownPosition,waitSeconds:s.clock.waitSeconds});
    const times=rows.map(row=>row.readyAt).filter(time=>time<cap);
    const expected=times.length?[{at,history,forecastTimes:[at,...times]}]:[];
    assert.deepEqual(d.beliefAudit.forecasts,expected,'Belief forecast');
    forecasts+=expected.length;
  }
  return {choices,forecasts};
}

function publicHistory(t,team,at){
  return [
    t.regionNotices.filter(x=>x.slot<=at),
    t.mainNotices.filter(x=>x.tick<=at&&x.recipients.includes(team))
      .map(({recipients,...notice})=>notice)
  ];
}

function compare(a,b){
  assert.deepEqual([a.inning,a.runner,a.start,a.cap],[b.inning,b.runner,b.start,b.cap]);
  const hunters=t=>t.decisions.filter(d=>d.team!==t.runner);
  const left=hunters(a),right=hunters(b);
  let checked=0;
  // Stop at the first public divergence. Never skip a changed choice
  // by filtering on its consequences (later own positions or RNG).
  for(let i=0;i<Math.max(left.length,right.length);i++){
    const x=left[i],y=right[i],at=Math.min(x?.at??Infinity,y?.at??Infinity);
    const team=x?.team??y.team;
    if(!same(publicHistory(a,team,at),publicHistory(b,team,at)))break;
    assert(x&&y,'missing hunter decision');
    assert.deepEqual([x.team,x.at,x.context,x.legalIds,x.rngBefore],
                     [y.team,y.at,y.context,y.legalIds,y.rngBefore]);
    assert.deepEqual(x.input,y.input,'hunter observation');
    assert.deepEqual([x.actionId,x.rngAfter],[y.actionId,y.rngAfter],'hunter choice');
    checked++;
  }
  return {checked,leftExcluded:left.length-checked,rightExcluded:right.length-checked};
}

for(const teamCount of [2,3])for(const c of conditions){
  test([teamCount,c.catalogueMode,c.hunterMode].join('-'),t=>{
    const g=planGroups().find(x=>x.profile==='reference'&&x.teamCount===teamCount&&x.seed===100054);
    const s=settingsForCondition(g,c);
    assert.equal(s.policyByRole.hunter,'P02');
    const starts=startPairs(s)[0];
    assert.notEqual(starts[0],starts[1]);
    const arms=starts.map(runner=>{
      const match=createBoardMatch({...s,starts:{...s.starts,runner},
        researchLoop:{...s.researchLoop,initialStations:starts}})({
        teamCount,seed:g.seed,encounter:'denied',researchControls:g.controls,h4Trace:true});
      assert.equal(match.result.kind,'normal');
      assert.equal(match.h4Trace.length,teamCount);
      auditTrace(g.id,c,match);
      const enabled=c.hunterMode==='belief';
      const counts=checkBelief(match.h4Trace,s,enabled);
      t.diagnostic(JSON.stringify(counts));
      if(enabled){
        assert(counts.forecasts>0);
        const d=match.h4Trace.flatMap(x=>x.decisions).find(x=>x.beliefAudit?.forecasts[0]?.history.length);
        assert(d,'missing nonempty history');
        // Mutate only private call evidence. Keep observations, actions and RNG intact.
        for(const [key,error] of [['choices',/Belief input/],['forecasts',/Belief forecast/]]){
          const saved=d.beliefAudit[key];
          d.beliefAudit[key]=[];
          assert.throws(()=>checkBelief(match.h4Trace,s,true),error);
          d.beliefAudit[key]=structuredClone(saved);
          d.beliefAudit[key][0].history[0].publishedAt=d.at+1;
          assert.throws(()=>checkBelief(match.h4Trace,s,true),error);
          d.beliefAudit[key]=saved;
        }
      }
      return match.h4Trace;
    });
    const rows=arms[0].map((a,i)=>compare(a,arms[1][i]));
    t.diagnostic(JSON.stringify(rows));
    assert(rows.some(r=>r.checked>0),'no comparable hunter decisions');
  });
}

test('reject injected observations and changed choices, exclude divergent public histories',()=>{
  const a={inning:'i1',runner:'A',start:0,cap:90,
    regionNotices:[{slot:1,zone:'x'},{slot:2,zone:'y'},{slot:4,zone:'z'}],
    mainNotices:[{tick:2,recipients:['C'],status:'pending'}],
    decisions:[{team:'B',at:3,context:null,legalIds:['wait','move'],rngBefore:1,
      input:{regionNotices:[{slot:2,zone:'y'}],mainNotices:[]},actionId:'wait',rngAfter:2}]};
  for(const patch of [{regionNotices:[a.regionNotices[2]]},{mainNotices:[a.mainNotices[0]]}]){
    const b=structuredClone(a);
    Object.assign(b.decisions[0].input,patch);
    assert.throws(()=>compare(a,b),/hunter observation/);
  }
  const b=structuredClone(a);
  b.decisions[0].actionId='move';
  assert.throws(()=>compare(a,b),/hunter choice/);
  b.regionNotices[0].zone='other';
  assert.deepEqual(compare(a,b),{checked:0,leftExcluded:1,rightExcluded:1});
});
