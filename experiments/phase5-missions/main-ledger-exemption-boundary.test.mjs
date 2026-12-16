// #22 / D028: compare actual existing settlement/ranking outputs.
// Main responsibility is not classified by the current adjudicator; the
// separate notification matrix below uses explicitly synthetic evidence.
import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyLedger,correct} from '../../engine/adjudication/adjudicate.mjs';
import {savePreparedNormal} from '../../engine/phase4-baseline/clocked-pair.mjs';
import {missionRank} from '../../engine/phase4-baseline/mission-rank.mjs';
import {projectMainNotice} from '../../engine/phase4-baseline/main-notice.mjs';

const T=12,match='main-boundary',revision='r1';
const plan=[{id:'m1',start:0,deadline:4}];
const config=(teams,runner,inning,mainPlan)=>({inning,runner,hunters:teams.filter(t=>t!==runner),
 systemActors:['S'],s:0,T,W:1,V:1,hard:30,now:14,closedThrough:13,mainPlan});
const event=(cfg,kind,target,actor,tick)=>({gate:true,inning:cfg.inning,id:'e1',seq:1,
 tick,receipt:tick,resolvedAt:tick,verdict:'verified',kind,target,actor});
const settle=(cfg,raw,ledger=emptyLedger())=>savePreparedNormal({match,revision,config:cfg,raw,ledger});
const endId=inning=>JSON.stringify([match,inning,'main','m1','end']);

function rotation(teams,mode,capture=false){
 let ledger=emptyLedger();
 const innings=[];
 for(const [i,runner] of teams.entries()){
   const inning='i'+i,cfg=config(teams,runner,inning,mode==='unissued'?[]:plan);
   const raw=capture?[event(cfg,'capture',null,cfg.hunters[0],2)]:
     mode==='achieved'?[event(cfg,'main-achieve','m1',runner,1)]:[];
   const source=settle(cfg,raw,ledger);
   assert.equal(source.kind,'settled');
   assert.equal(source.proof,'direct');
   ledger=source.ledger;
   if(mode==='unissued'){
     assert.deepEqual(source.result.main,[]);
     assert.equal(ledger.appliedEffects.includes(endId(inning)),false);
   }else{
     const expected=capture?'expired':mode;
     assert.equal(source.result.main[0].result.status,expected);
     assert.equal(source.result.main[0].result.attribution,'undetermined');
     assert.equal(ledger.appliedEffects.filter(x=>x===endId(inning)).length,1);
     assert.equal(source.emitted.filter(x=>x.id===endId(inning)).length,1);
   }
   const replay=settle(cfg,raw,ledger);
   assert.equal(replay.kind,'settled');
   assert.equal(replay.duplicate,true);
   assert.deepEqual(replay.emitted,[]);
   assert.deepEqual(replay.ledger,ledger);
   innings.push({inning,revision,runner,source});
 }
 const args={match,teams,T,K:8,Q:8,subPoint:0,normal:true,innings,ledger};
 const rank=missionRank(args);
 assert.equal(rank.kind,'candidate-only');
 const corrected=correct(ledger,{match,inning:innings[0].inning,revision:'r2',
   supersedes:revision,reason:'fixture-review',evidenceRef:'fixture',proposedResult:innings[0].source.result});
 assert.equal(missionRank({...args,ledger:corrected}).kind,'hold');
 return rank;
}

for(const teams of [['A','B'],['A','B','C']]){
 test('main outcome does not directly change base ranking: '+teams.length+' teams',()=>{
   const unissued=rotation(teams,'unissued');
   assert.deepEqual(rotation(teams,'failed'),unissued);
   assert.deepEqual(rotation(teams,'achieved'),unissued);
   assert.deepEqual(rotation(teams,'failed',true),rotation(teams,'unissued',true));
 });
 test('safety exception does not apply a main end effect or normal score: '+teams.length+' teams',()=>{
   const cfg={...config(teams,'A','i1',plan),stop:{tick:2,kind:'safety'}};
   const ledger=emptyLedger();
   const source=settle(cfg,[],ledger);
   assert.equal(source.kind,'exception');
   assert.deepEqual(source.ledger,ledger);
   assert.deepEqual(source.emitted,[]);
 });
 test('D028/D035 synthetic attribution matrix: '+teams.length+' teams',()=>{
   const settings={inning:'i1',s:0,T,hard:30,hunters:teams.slice(1),
     main:{id:'m1',kind:'visit-any',condition:{stationIds:['a']},deadline:4},
     approvedAttributes:['fixture-attribute']};
   const continuity=t=>({inning:'i1',verified:true,kind:'continuity',through:t,receipt:t});
   for(const status of ['achieved','failed','expired','invalid','interrupted']){
     for(const responsibility of ['player','non-player','undetermined']){
       const result={inning:'i1',verified:true,kind:'result',target:'m1',receipt:5,status,responsibility,
         attributes:['fixture-attribute','private-location']};
       assert.equal(projectMainNotice(settings,[result,continuity(4)],[],4).status,'pending');
       const known=projectMainNotice(settings,[result,continuity(8)],[],8);
       assert.equal(known.status,status);
       assert.deepEqual(known.recipients,teams.slice(1));
       assert.deepEqual(known.attributes,status==='failed'&&responsibility==='player'?['fixture-attribute']:[]);
       assert.equal(projectMainNotice(settings,[result],[],8),null);
       assert.equal(projectMainNotice(settings,[result,continuity(8)],[{tick:8,receipt:8}],8),null);
       assert.equal(projectMainNotice(settings,[result,continuity(T)],[],T),null);
       assert.deepEqual(projectMainNotice({...settings,approvedAttributes:[]},[result,continuity(8)],[],8).attributes,[]);
     }
   }
   const failure={inning:'i1',verified:true,kind:'result',target:'m1',receipt:5,status:'failed',
     responsibility:'player',attributes:['fixture-attribute']};
   const conflict={...failure,responsibility:'non-player'};
   assert.deepEqual(projectMainNotice(settings,[failure,conflict,continuity(8)],[],8).attributes,[]);
 });
}
