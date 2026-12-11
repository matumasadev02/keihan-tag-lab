import assert from 'node:assert/strict';
import {createBoardMatch} from '../../engine/phase4-baseline/board-match.mjs';
import {railSettings} from './rail-four-condition.mjs';
// Same four-station connected subgraph plus 55 isolated synthetic stations.
// This is a functional positive control, not the fixed 59-station geography.
const base=railSettings(),extra=Array.from({length:55},(_,i)=>'extra-'+i);
const stations=[...base.board.input.stations,...extra];
const board={...base.board,input:{...base.board.input,stations},competitionStations:stations};
const settings={...base,board,regionConfig:{...base.regionConfig,regions:{...base.regionConfig.regions,unused:extra}},
 researchLoop:{...base.researchLoop,eventMode:true,maxStations:59,missionMode:'M2a',hunterMode:'belief',runnerMode:'lookahead'}};
const run=createBoardMatch(settings),scenario={teamCount:2,seed:100044,encounter:'denied'},r=run(scenario).result;
assert.equal(r.kind,'normal');
assert.deepEqual(run(scenario).result,r);
assert.equal(r.innings.length,2);
const issued=r.boardInnings.filter(i=>i.researchProposalTrace?.proposal).length;
const achieved=r.innings.reduce((s,i)=>s+i.main.filter(m=>m.result?.status==='achieved').length,0);
const selected=r.boardInnings.flatMap(i=>i.researchActions).filter(a=>a.reason==='belief-station-presence').length;
assert.ok(issued>0);assert.ok(achieved>0);assert.ok(selected>0);
const bounded=createBoardMatch({...settings,researchLoop:{...settings.researchLoop,maxTotalNodes:1}})(scenario).result;
assert.equal(bounded.kind,'normal');
assert.ok(bounded.boardInnings.every(i=>i.researchProposalTrace?.internalStatus==='budget-exhausted'&&i.researchProposalTrace.proposal===null));
console.log('EVENT_MODE_POSITIVE_CONTROL '+JSON.stringify({stations:59,issued,achieved,selected,bounded:bounded.boardInnings.map(i=>i.researchProposalTrace.diagnostics?.stage)}));
