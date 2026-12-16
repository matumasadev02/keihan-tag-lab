import test from 'node:test';
import assert from 'node:assert/strict';
import {fixtureMainSlot,fixtureMainNotice} from './main-slot-notice-boundary.mjs';
import {proposeVerifiedVisit} from './verified-m2-pipeline.mjs';
import {replayM3} from './m3-replay.mjs';
import {adjudicateInning} from '../../engine/adjudication/adjudicate.mjs';

const stations=['a','b','c','d'];
const board={kind:'synthetic-board-input',input:{horizon:20,stations,trips:[],walks:[
 {linkId:'ac',fromStationId:'a',toStationId:'c',duration:2},{linkId:'bc',fromStationId:'b',toStationId:'c',duration:3}],
 buffers:{initial:0,walk:2,samePlatform:1,differentPlatform:4}},competitionStations:stations};
const templates=[{id:'bad',kind:'visit-any',stationIds:['d']},{id:'visit',kind:'visit-any',stationIds:['c']}];
const input={board,at:0,deadline:4,cap:12,slot:0,seed:42,method:'M2a',weights:[1,1,1],targetDifficulty:500,strictInterior:true,
 initialStations:['a','b'],inningId:'i1',runner:'A',regions:{west:['a','b'],east:['c','d']},frames:[],pois:[],templates};
const clock={inning:'i1',s:0,T:12,hard:30,hunters:['B','C']};
const schedule={slot:0,at:0,deadline:4};
const cont=(t,extra={})=>({inning:'i1',verified:true,kind:'continuity',through:t,receipt:t,...extra});
const issue=(generated,events=[cont(0)],publicStops=[])=>fixtureMainSlot({schedule,clock,events,publicStops,publicOutput:generated.publicOutput});
const notice=(issued,slot,events,publicStops=[])=>fixtureMainNotice({issued,clock,slot,events,publicStops});
const good=proposeVerifiedVisit(input);
const empty=proposeVerifiedVisit({...input,templates:[templates[0]]});
const acceptedEmpty=replayM3(input,{status:'ok',text:'{"candidateIds":[]}'}).result;
const budget=proposeVerifiedVisit({...input,maxStates:1});

test('empty, budget and valid empty replay have identical public output and no main plan or end effect',()=>{
 const no=issue(empty);
 assert.deepEqual(no,{context:clock,publicIssue:{slot:0,at:0,main:null},mainPlan:[]});
 for(const g of [acceptedEmpty,budget])assert.deepEqual(issue(g),no);
 const cfg={...clock,hunters:['B'],W:1,V:1,now:14,closedThrough:13,runner:'A',systemActors:['S'],mainPlan:no.mainPlan};
 const result=adjudicateInning(cfg,[]);
 assert.equal(result.kind,'normal');
 assert.deepEqual(result.main,[]);
 assert.deepEqual(result.effects,[]);
 assert.deepEqual(result.score,adjudicateInning({...cfg,mainPlan:[]},[]).score);
 assert.equal(notice(no,4,[cont(4)]),null);
});

test('verified synthetic proposal feeds existing adjudication and notice, not achievement evidence',()=>{
 const issued=issue(good);
 assert.deepEqual(issued.mainPlan,[{id:'fixture-main-0',start:0,deadline:4}]);
 const result=adjudicateInning({...clock,W:1,V:1,now:14,closedThrough:13,runner:'A',systemActors:['S'],mainPlan:issued.mainPlan},[]);
 assert.equal(result.kind,'normal');
 assert.equal(result.main[0].result.status,'failed');
 assert.equal(notice(issued,3,[cont(3)]),null);
 assert.equal(notice(issued,4,[cont(0)]),null);
 const pending=notice(issued,4,[cont(4)]);
 assert.equal(pending.status,'pending');
 assert.deepEqual(pending.recipients,['B','C']);
 const failed={inning:'i1',verified:true,kind:'result',target:'fixture-main-0',receipt:5,status:'failed',responsibility:'non-player',attributes:['private-location']};
 assert.equal(notice(issued,4,[cont(4),failed]).status,'pending');
 const known=notice(issued,8,[cont(8),failed]);
 assert.equal(known.status,'failed');
 assert.deepEqual(known.attributes,[]);
 assert.deepEqual(notice(issued,8,[cont(8),{...failed,responsibility:'player'}]).attributes,[]);
 assert.equal(notice(issued,8,[cont(8),failed],[{tick:8,receipt:8}]),null);
 assert.equal(notice(issued,12,[cont(12),failed]),null);
});

test('issue guard, invalid transport fallback and secret input differences',()=>{
 const issued=issue(good);
 assert.deepEqual(issue(good,[]),issue(empty));
 assert.deepEqual(issue(good,[cont(0,{inning:'old'})]),issue(empty));
 assert.deepEqual(issue(good,[cont(0,{receipt:1})]),issue(empty));
 assert.deepEqual(issue(good,[cont(0)],[{tick:0,receipt:0}]),issue(empty));
 assert.deepEqual(issue(replayM3(input,{status:'unavailable',text:null}).result),issued);
 assert.deepEqual(issue(proposeVerifiedVisit({...input,privateActualStation:'d',privateSub:'other'})),issued);
 assert.throws(()=>issue({...good,publicOutput:{...good.publicOutput,at:1}}),TypeError);
 assert.throws(()=>issue({...good,publicOutput:{...good.publicOutput,proposal:{...good.publicOutput.proposal,private:'d'}}}),TypeError);
});

test('attribute projection and D028 guard, including caller-supplied approval',()=>{
 const attribute=proposeVerifiedVisit({...input,templates:[{id:'statue',kind:'attribute',attribute:'statue'}],
   pois:[{id:'p',stationId:'c',attribute:'statue',confirmed:true}]});
 const issued=issue(attribute);
 assert.deepEqual(issued.publicIssue.main.condition,{attribute:'statue'});
 const result={inning:'i1',verified:true,kind:'result',target:'fixture-main-0',receipt:4,
   status:'failed',responsibility:'player',attributes:['station-zone']};
 const n=fixtureMainNotice({issued,clock:{...clock,approvedAttributes:['station-zone']},
   events:[cont(4),result],publicStops:[],slot:4});
 assert.equal(n.status,'failed');
 assert.deepEqual(n.attributes,[]);
});

test('strict interior, upper bound, duplicate stations and unverified continuity',()=>{
 const run=(s,output=good.publicOutput)=>fixtureMainSlot({schedule:s,clock,
   publicOutput:output,events:[cont(0)],publicStops:[]});
 const proposalAt=deadline=>({...good.publicOutput,proposal:{...good.publicOutput.proposal,deadline}});
 assert.throws(()=>run({...schedule,deadline:1},proposalAt(1)),TypeError);
 assert.throws(()=>run({...schedule,deadline:12},proposalAt(12)),TypeError);
 assert.doesNotThrow(()=>run({...schedule,deadline:2},{...good.publicOutput,proposal:null}));
 assert.throws(()=>run(schedule,{...good.publicOutput,proposal:{...good.publicOutput.proposal,stationIds:['c','c']}}),TypeError);
 const reversed=['d','c'];
 const sorted=run(schedule,{...good.publicOutput,proposal:{...good.publicOutput.proposal,stationIds:reversed}});
 assert.deepEqual(sorted.publicIssue.main.condition.stationIds,['c','d']);
 assert.deepEqual(reversed,['d','c']);
 assert.deepEqual(issue(good,[cont(0,{verified:false})]),issue(empty));
 assert.deepEqual(issue(good,[cont(0)],[{tick:0,receipt:1}]),issue(good));
});

test('notice rejects cross-inning, clock, role and plan mismatches',()=>{
 const issued=issue(good);
 const run=(value,c=clock)=>fixtureMainNotice({issued:value,clock:c,events:[cont(4)],publicStops:[],slot:4});
 for(const c of [{...clock,inning:'i2'},{...clock,T:13},{...clock,hard:31},
   {...clock,hunters:['B']},{...clock,hunters:['B','D']},{...clock,hunters:['B','B']},{...clock,hunters:undefined}])
   assert.throws(()=>run(issued,c),TypeError);
 assert.throws(()=>run({...issued,mainPlan:[]}),TypeError);
 assert.throws(()=>run({...issued,mainPlan:[{...issued.mainPlan[0],deadline:5}]}),TypeError);
 assert.throws(()=>run({...issued,publicIssue:{...issued.publicIssue,main:{...issued.publicIssue.main,condition:{stationIds:['c'],secret:'d'}}}}),TypeError);
 assert.throws(()=>run({...issue(empty),mainPlan:issued.mainPlan}),TypeError);
 assert.throws(()=>run(null),TypeError);
 assert.deepEqual(run(issued).recipients,['B','C']);
});
