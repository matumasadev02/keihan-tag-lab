import assert from 'node:assert/strict';
import {missionRank} from './mission-rank.mjs';
import {savePreparedNormal} from './clocked-pair.mjs';
import {emptyLedger,correct} from '../adjudication/adjudicate.mjs';
for(const teams of [['A','B'],['A','B','C']]){
  const match='m'+teams.length,innings=[];let ledger=emptyLedger();
  for(const [index,runner] of teams.entries()){
    const inning='i'+index,revision='r1',s=index*20;
    const config={inning,runner,hunters:teams.filter(t=>t!==runner),systemActors:['S'],s,T:12,W:2,V:1,now:s+15,closedThrough:s+14,hard:100,mainPlan:[]};
    const ev=(seq,t,kind,actor,extra={})=>({gate:true,inning,id:'e'+seq,seq,tick:s+t,receipt:s+t,verdict:'verified',resolvedAt:s+t,kind,target:'g',actor,...extra});
    const raw=index===0?[ev(1,1,'request',runner,{deadline:s+4}),ev(2,2,'offer','S',{deadline:s+4,challengeLength:6}),ev(3,3,'accept',runner),ev(4,5,'sub-achieve',runner)]:[];
    const source=savePreparedNormal({match,revision,config,raw,ledger});
    assert.equal(source.kind,'settled');ledger=source.ledger;
    innings.push({inning,revision,runner,source});
  }
  const args={match,teams,T:12,K:8,Q:8,subPoint:0,normal:true,innings,ledger};
  assert.deepEqual(missionRank(args).groups,[teams]);
  const scored=missionRank({...args,subPoint:1});
  assert.deepEqual(scored.groups,[['A'],teams.slice(1)]);
  assert.equal(scored.runnerTotals.A,'216');
  assert.deepEqual(missionRank({...args,subPoint:1,innings:[...innings,innings[0]]}),scored);
  assert.equal(missionRank({...args,normal:false}).kind,'hold');
  assert.equal(missionRank({...args,innings:innings.slice(1)}).kind,'hold');
  const corrected=correct(ledger,{match,inning:'i0',revision:'r2',supersedes:'r1',reason:'review',evidenceRef:'fixture',proposedResult:innings[0].source.result});
  assert.equal(missionRank({...args,ledger:corrected}).kind,'hold');
}
console.log('Mission rank checks passed');
