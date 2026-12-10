import assert from 'node:assert/strict';
import {runMissionResourceFixture} from './mission-resource.mjs';
import {missionRank} from './mission-rank.mjs';
import {correct} from '../adjudication/adjudicate.mjs';

const subScript=[
  {at:0,kind:'request',generation:'g',actor:'A'},
  {at:1,kind:'offer',generation:'g',actor:'S'},
  {at:2,kind:'accept',generation:'g',actor:'A'},
  {at:3,kind:'sub-achieve',generation:'g',actor:'A',verified:true},
];
const run=(teamCount,runner,inning,ledger,resourceLedger,mission=false)=>
  runMissionResourceFixture({seed:0,teamCount,runner,inning,ledger,resourceLedger,
    visitMission:mission,subScript:mission?subScript:null});

for(const teams of [['A','B'],['A','B','C']]){
  const match='mission-fixture', first=run(teams.length,'A','i1',undefined,undefined,true);
  assert.equal(first.kind,'settled');
  assert.deepEqual(first.source.result.sub.map(x=>[x.id,x.result.status]),[['g','achieved']]);

  const subEffect='["mission-fixture","i1","sub","g","end"]';
  assert.deepEqual(first.ledger.appliedEffects.filter(id=>id===subEffect),[subEffect]);
  const emitted=first.source.emitted.filter(x=>x.id===subEffect);
  assert.equal(emitted.length,1);
  assert.deepEqual(first.ledger.settlements[0].payload.result.sub,first.source.result.sub);

  const moves=first.resource.ledger;
  assert.ok(moves.length>0);
  assert.ok(moves.every(x=>x.charge===0));
  const moveIds=moves.map(x=>x.id);
  const replay=run(teams.length,'A','i1',first.ledger,moves,true);
  assert.equal(replay.kind,'settled');
  assert.equal(replay.source.duplicate,true);
  assert.deepEqual(replay.source.emitted,[]);
  assert.deepEqual(replay.ledger,first.ledger);
  assert.deepEqual(replay.ledger.settlements[0].payload.result.sub,first.source.result.sub);
  assert.deepEqual(replay.resource.ledger.map(x=>x.id),moveIds);
  assert.deepEqual(replay.resource.ledger,moves);

  const pending=correct(first.ledger,{match,inning:'i1',revision:'r2',supersedes:'r1',
    reason:'review',evidenceRef:'fixture',proposedResult:first.source.result});
  const blocked=run(teams.length,'A','i1',pending,moves,true);
  assert.equal(blocked.kind,'settled');
  assert.equal(blocked.wait.kind,'hold');
  assert.deepEqual(blocked.ledger,pending);
  assert.deepEqual(blocked.resource.ledger,moves);

  const innings=[{inning:'i1',revision:'r1',runner:'A',source:first.source}];
  let ledger=replay.ledger,resourceLedger=replay.resource.ledger;
  for(const [index,runner] of teams.slice(1).entries()){
    const inning=`i${index+2}`;
    const next=run(teams.length,runner,inning,ledger,resourceLedger);
    assert.equal(next.kind,'settled');
    ledger=next.ledger;resourceLedger=next.resource.ledger;
    innings.push({inning,revision:'r1',runner,source:next.source});
  }
  assert.ok(resourceLedger.every(x=>x.charge===0));

  const args={match,teams,T:12,K:8,Q:8,subPoint:1,normal:true,innings,ledger};
  const ranked=missionRank(args);
  assert.equal(ranked.kind,'candidate-only');
  assert.equal(ranked.denominator,'24');
  assert.equal(ranked.runnerTotals.A,'216');
  assert.ok(teams.slice(1).every(team=>ranked.runnerTotals[team]==='192'));
  assert.equal(ranked.groups[0][0],'A');
  assert.deepEqual(missionRank({...args,innings:[...innings,{...innings[0],source:replay.source}]}),ranked);
  const pendingComplete=correct(ledger,{match,inning:'i1',revision:'r2',supersedes:'r1',
    reason:'review',evidenceRef:'fixture',proposedResult:first.source.result});
  assert.equal(missionRank({...args,ledger:pendingComplete}).kind,'hold');
}
console.log('Mission end-effect replay, free-move audit and role-rotation projection checks passed');
