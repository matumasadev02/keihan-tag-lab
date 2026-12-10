import {execFileSync} from 'node:child_process';
import {recordFreeMoves} from '../../../engine/phase4-baseline/mission-rows.mjs';
import {fileURLToPath} from 'node:url';
import {createBoardMatch} from '../../../engine/phase4-baseline/board-match.mjs';
import {loadBoardInput} from '../../../engine/phase4-baseline/board-input.mjs';
import {clock,scheduleOptions,competitionStations,syntheticRegionConfig} from './run.mjs';

function inspect(match,condition){
 const r=match.result,check=(v,m)=>{if(!v)throw Error(condition+": "+m)};
 const first=r.boardInnings[0],start=first.start,events=first.events,stop=events.at(-1),reports=events.filter(e=>e.kind==="synthetic-report");
 check(events.every(e=>e.at<=stop.at),"event after stop");
 check(r.timeline.some(e=>e.kind==="stop"&&e.inning===first.inning&&e.at===stop.at),"stop timeline");
 if(condition==="allowed"){
  check(reports.length===match.scenario.teamCount-1&&reports.every(e=>e.at===start&&e.receipt===start+1&&e.classification==="eligible"),"initial classified reports");
  check(stop.kind==="capture-receipt"&&stop.at===start+1,"receipt stop");
  check(r.kind==="normal"&&r.innings.length===match.scenario.teamCount&&r.innings.every(i=>i.kind==="normal"&&i.reason==="capture"&&i.L===0),"normal capture");
  check(r.boardInnings.length===r.innings.length,"capture inning count");
  for(const inn of r.boardInnings){
   const last=inn.events.at(-1),rs=inn.events.filter(e=>e.kind==="synthetic-report");
   check(rs.length===match.scenario.teamCount-1&&rs.every(e=>e.at===inn.start&&e.receipt===inn.start+1&&e.classification==="eligible"),"all capture reports");
   check(last.kind==="capture-receipt"&&last.at===inn.start+1&&inn.events.every(e=>e.at<=last.at),"all capture stops");
   check(r.timeline.some(e=>e.kind==="stop"&&e.inning===inn.inning&&e.at===last.at),"all capture timeline");
   check(inn.regionNotices.length===0,"all capture boundary notices");
  }
 }else if(condition==="no-facility"){
  check(r.kind==="normal"&&r.innings.length===match.scenario.teamCount&&r.innings.every(i=>i.kind==="normal"&&i.reason==="cap"&&i.L===match.manifest.clock.T),"cap without facility");
  check(r.boardInnings.every(i=>i.records.length===0&&i.events.every(e=>!["synthetic-report","capture-receipt"].includes(e.kind))),"capture without facility");
  check(stop.kind==="cap","cap marker");
 }else if(condition==="safety"){
  check(reports.length===match.scenario.teamCount-1&&reports.every(e=>e.receipt===start+1&&e.classification==="eligible"),"same eligible receipts");
  check(stop.kind==="safety"&&stop.at===start+1,"safety stop");
  check(events.every(e=>e.at<stop.at||e.kind==="safety"),"action at safety boundary");
  check(first.regionNotices.length===0,"notice at safety boundary");
  check(r.kind==="review-required"&&r.boardInnings.length===1&&r.innings.length===0&&r.ledger.settlements.length===0,"no normal settlement");
  check(match.scenario.teamCount===2?r.winner===null:r.rankGroups===null,"rank held");
 }else throw Error("condition");
 return {condition,teamCount:match.scenario.teamCount,kind:r.kind,reason:r.reason,stop:stop.kind,stopOffset:stop.at-start,firstReports:reports.length,firstNotices:first.regionNotices.length,settled:r.innings.length,captures:r.innings.filter(i=>i.reason==="capture").length,caps:r.innings.filter(i=>i.reason==="cap").length,winner:r.winner??null,rankGroups:r.rankGroups??null};
}

function auditMoves(innings,matchId,record){
 const check=(x,m)=>{if(!x)throw Error(m)};
 let ledger=[];
 const expected=[];
 for(const inn of innings){
  inn.events.forEach((e,index)=>{if(e.kind==="action"&&["walking","on-train"].includes(e.position?.mode))expected.push({id:JSON.stringify([matchId,inn.inning,index]),team:e.team,at:e.at,mode:e.position.mode,charge:0});});
  const res=record(ledger,{match:matchId,inning:inn.inning,events:inn.events});
  check(res.kind==="recorded","movement audit");ledger=res.ledger;
 }
 check(JSON.stringify(ledger)===JSON.stringify(expected),"recorded moves mismatch");
 check(new Set(ledger.map(r=>r.id)).size===ledger.length&&ledger.every(r=>r.charge===0),"zero charge/unique");
 const original=JSON.stringify(ledger);
 for(const inn of innings){
  const res=record(ledger,{match:matchId,inning:inn.inning,events:inn.events});
  check(res.kind==="recorded"&&JSON.stringify(res.ledger)===original,"duplicate replay");
 }
 let conflictChecked=false;
 for(const inn of innings){
  const idx=inn.events.findIndex(e=>e.kind==="action"&&["walking","on-train"].includes(e.position?.mode));
  if(idx<0)continue;
  const altered=JSON.parse(JSON.stringify(inn.events));altered[idx].at++;
  const res=record(ledger,{match:matchId,inning:inn.inning,events:altered});
  check(res.kind==="hold"&&JSON.stringify(res.ledger)===original&&JSON.stringify(ledger)===original,"conflicting replay");
  conflictChecked=true;break;
 }
 return {count:ledger.length,conflictChecked,zeroCharge:true,replayUnchanged:true,ledger};
}

function selfTest(){
 const match={scenario:{teamCount:2},manifest:{clock:{T:1800}},result:{kind:"review-required",winner:null,boardInnings:[{inning:"i",start:300,events:[{kind:"synthetic-report",at:300,receipt:301,classification:"eligible"},{kind:"safety",at:301}],regionNotices:[],records:[]}],timeline:[{kind:"stop",inning:"i",at:301}],innings:[],ledger:{settlements:[]}}};
 const a=inspect(match,"safety");
 if(a.stopOffset!==1||a.settled!==0)throw Error("safety fixture");
 let rejected=false;try{const bad=structuredClone(match);bad.result.boardInnings[0].events.splice(1,0,{kind:"action",at:301,team:"A"});inspect(bad,"safety");}catch{rejected=true;}if(!rejected)throw Error("same tick action");
 rejected=false;try{const bad=structuredClone(match);bad.result.winner="A";inspect(bad,"safety");}catch{rejected=true;}if(!rejected)throw Error("held rank");
 const innings=[{inning:"i1",events:[{kind:"action",team:"A",at:5,position:{mode:"walking"}},{kind:"complete",team:"A",at:8,position:{mode:"station"}},{kind:"action",team:"B",at:8,position:{mode:"on-train"}}]},{inning:"i2",events:[{kind:"action",team:"B",at:15,position:{mode:"waiting"}},{kind:"action",team:"A",at:16,position:{mode:"walking"}}]}];
 const audit=auditMoves(innings,"audit",recordFreeMoves);
 if(audit.count!==3||!audit.conflictChecked||!audit.zeroCharge||!audit.replayUnchanged)throw Error("movement audit fixture");
 const empty=auditMoves([],"empty",recordFreeMoves);
 if(empty.count!==0||empty.conflictChecked)throw Error("empty audit fixture");
 return {tests:5,passed:5};
}

const args=process.argv.slice(2);
if(args.length>1||args.some(x=>x!=='--self-test'))throw Error('usage: node paired-safety-facility.mjs [--self-test]');
if(args[0]==='--self-test'){console.log(JSON.stringify(selfTest()));process.exit(0);}
const cwd=fileURLToPath(new URL('../../..',import.meta.url));
const git=args=>execFileSync('git',args,{cwd,encoding:'utf8'}).trim();
const head=git(['rev-parse','HEAD']);
if(git(['status','--porcelain']))throw Error('clean worktree required');
const board=loadBoardInput({scheduleOptions,competitionStations});
const starts={runner:'jr_kyoto',hunters:['jr_kyoto','jr_kyoto']};
const regionConfig={...syntheticRegionConfig,publicationOffsets:[1],observationDelaySeconds:0};
const policies={runner:'P01',hunter:'P01'};
const settings={board,clock,starts,K:8,Q:16,policyByRole:policies,regionConfig};
const allowed=createBoardMatch({...settings,facilities:['jr_kyoto']});
const denied=createBoardMatch({...settings,facilities:[]});
const rows=[];
for(const teamCount of [2,3]){
 const scenario={teamCount,seed:42,encounter:'verified'};
 for(const [condition,run,safetyAt] of [['allowed',allowed,null],['no-facility',denied,null],['safety',allowed,1]]){
  const match=run({...scenario,safetyAt});
  const audit=auditMoves(match.result.boardInnings,JSON.stringify([teamCount,condition]),recordFreeMoves);
  if(condition==='no-facility'&&!audit.conflictChecked)throw Error('no movement coverage');
  rows.push({condition,summary:inspect(match,condition),audit,match});
 }
}
if(git(['rev-parse','HEAD'])!==head||git(['status','--porcelain']))throw Error('worktree changed');
console.log(JSON.stringify({version:1,status:'unadopted synthetic safety comparison',head,sourceHashes:board.sourceHashes,clock,scheduleOptions,starts,policies,regionConfig,rows},null,2));
