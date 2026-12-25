// Development-only paired histories. No reserved group or evaluation input.
import assert from 'node:assert/strict';
import {isDeepStrictEqual as same} from 'node:util';
import test from 'node:test';
import {createBoardMatch} from '../../engine/phase4-baseline/board-match.mjs';
import {conditions,planGroups,settingsForCondition} from './phase5-b-pilot.mjs';
import {startPairs} from './ordinary-public-positive-pairs.mjs';
import {auditTrace} from './h4-development-audit.mjs';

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
