import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {createRoutingEngine} from '../../../engine/routing/earliest-arrival.mjs';
import {loadBoardInput} from '../../../engine/phase4-baseline/board-input.mjs';
import {createBoardMatch} from '../../../engine/phase4-baseline/board-match.mjs';
import {scheduleOptions,clock,starts,facilities,competitionStations} from '../board-match/run.mjs';

function candidateAudit(engine,board,origin,starts,offsets){
 const ok=(x,m)=>{if(!x)throw Error(m)};
 const eligible=[...board.competitionStations].sort();ok(eligible.length===59&&eligible.includes(origin),"board scope");
 const rows=[];
 for(const start of starts){
  let prev=new Set();
  for(const offset of offsets){
   const deadline=start+offset,found=engine.earliestArrivals({origin,startTime:start,deadline},eligible);
   const candidates=eligible.filter(s=>found.has(s)&&found.get(s)<=deadline);
   ok(candidates.includes(origin)&&[...prev].every(s=>candidates.includes(s)),"candidate monotonicity");
   prev=new Set(candidates);
   rows.push({start,offset,count:candidates.length,includingOrigin:candidates,excludingOrigin:candidates.filter(s=>s!==origin).length});
  }
 }
 return rows;
}

function missionRows(match){
 const r=match.result,config=match.manifest.mainMission,ok=(v,m)=>{if(!v)throw Error(m)};
 ok(config&&Array.isArray(r.boardInnings)&&Array.isArray(r.innings),"mission match shape");
 const byId=new Map(r.innings.map(x=>[x.inning,x]));
 ok(byId.size===r.innings.length&&new Set(r.boardInnings.map(x=>x.inning)).size===r.boardInnings.length,"duplicate inning");
 const rows=r.boardInnings.map(inn=>{
  const start=inn.start,sample=start+config.sampleOffset,deadline=start+config.deadlineOffset,settled=byId.get(inn.inning);
  if(!settled)return {inning:inn.inning,runner:inn.runner,start,sample,deadline,status:"unsettled",terminal:null};
  ok(settled.runner===inn.runner&&settled.main.length===1,"settled mission scope");
  const m=settled.main[0];
  ok(m.id==="m1"&&m.start===start&&m.deadline===deadline,"mission clock mismatch");
  const status=m.result?.status??"not-issued";
  ok(["achieved","failed","expired","interrupted","not-issued"].includes(status),"unexpected status");
  if(status==="achieved")ok(m.result.t===sample&&sample<settled.terminal,"achievement time");
  if(status==="failed")ok(m.result.t===deadline,"failure time");
  return {inning:inn.inning,runner:inn.runner,start,sample,deadline,status,terminal:settled.terminal,at:m.result?.t??null};
 });
 ok(rows.filter(x=>x.status!=="unsettled").length===r.innings.length,"unmapped settled inning");
 return rows;
}

function selfTest(){
 const eq=(a,b)=>{if(JSON.stringify(a)!==JSON.stringify(b))throw Error("test mismatch")};
 const base={manifest:{mainMission:{sampleOffset:30,deadlineOffset:60}},result:{boardInnings:[{inning:"i1",runner:"A",start:300},{inning:"i2",runner:"B",start:2450}],innings:[{inning:"i1",runner:"A",terminal:2100,main:[{id:"m1",start:300,deadline:360,result:{status:"achieved",t:330}}]}]}};
 eq(missionRows(base).map(r=>r.status),["achieved","unsettled"]);
 const failure=JSON.parse(JSON.stringify(base));failure.result.innings[0].main[0].result={status:"failed",t:360};eq(missionRows(failure)[0].status,"failed");
 const expired=JSON.parse(JSON.stringify(base));expired.result.innings[0].terminal=320;expired.result.innings[0].main[0].result={status:"expired",t:320};eq(missionRows(expired)[0].status,"expired");
 let refused=false;try{const bad=JSON.parse(JSON.stringify(base));bad.result.innings[0].terminal=330;missionRows(bad);}catch{refused=true;}eq(refused,true);
 return {tests:4,passed:4};
}

const args=process.argv.slice(2);
if(args.length>1||args.some(x=>!['--self-test','--candidates'].includes(x)))throw Error('usage: node run.mjs [--self-test|--candidates]');
if(args[0]==='--self-test'){console.log(JSON.stringify(selfTest()));process.exit(0);}
const repo=fileURLToPath(new URL('../../..',import.meta.url));
const git=args=>execFileSync('git',args,{cwd:repo,encoding:'utf8'}).trim();
const head=git(['rev-parse','HEAD']);
if(git(['status','--porcelain']))throw Error('requires clean worktree');
const expected={
  "data/keihan-3way/stations.json": "3ea50316c987e6c33746fc77c18bd094747fb7d9",
  "data/keihan-3way/rail-edges.json": "efb6d6465d26d7877e9524a57683ff75072cc0c2",
  "data/keihan-3way/walk-edges.json": "8eb32b9a39f2e6f812efb4a2afefd2d4987bb393",
  "data/keihan-3way/hankyu-service-patterns.json": "7fe17fbc05a1968a7877ef71472e71c02483640f"
};
for(const [path,sha] of Object.entries(expected)){
 const bytes=readFileSync(new URL('../../../'+path,import.meta.url));
 if(createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex')!==sha)throw Error('input blob mismatch '+path);
}
const board=loadBoardInput({scheduleOptions,competitionStations});
const nominalStarts=[300,2450,4600],offsets=[30,300,600];
const candidates=candidateAudit(createRoutingEngine(board.input),board,starts.runner,nominalStarts,offsets);
const objectives=[{id:'stay',stationId:'jr_takatsuki',sampleOffset:30,deadlineOffset:60},{id:'visit',stationId:'jr_ibaraki',sampleOffset:600,deadlineOffset:660}];
const seeds=[0,42,1024,65535,20261210],encounters=['verified','denied','unknown','verified','denied'];
const base={status:'unadopted fixed main mission experiment',head,expected,scheduleOptions,clock,starts,facilities,nominalStarts,offsets,candidates,objectives,seeds,encounters};
if(args[0]==='--candidates'){console.log(JSON.stringify(base,null,2));process.exit(0);}
const rows=[];
for(const {id,...mainMission} of objectives){
 const runs=['P02','P04'].map(runner=>createBoardMatch({board,clock,starts,facilities,K:8,Q:16,policyByRole:{runner,hunter:'P01'},mainMission}));
 for(const teamCount of [2,3])for(const [i,seed] of seeds.entries()){
  const scenario={teamCount,seed,encounter:encounters[i]};
  const sides=runs.map((run,j)=>{
   const policy=['P02','P04'][j];
   try{
    const match=run(scenario),r=match.result;
    const status=r.timeline.some(e=>e.kind==='settlement'&&e.status==='exception')?'exception':r.kind==='normal'?'completed':['review-required','blocked'].includes(r.kind)?'pending':'failure';
    return {policy,status,missions:missionRows(match),result:r};
   }catch(e){return {policy,status:'failure',error:{name:e.name,message:e.message},missions:[]};}
  });
  rows.push({objective:id,scenario,sides});
 }
}
const states=['achieved','failed','expired','interrupted','not-issued','unsettled'];
function counts(ms){return Object.fromEntries(states.map(s=>[s,ms.filter(m=>m.status===s).length]));}
const summaries=objectives.flatMap(o=>[2,3].map(teamCount=>{
 const pairs=rows.filter(r=>r.objective===o.id&&r.scenario.teamCount===teamCount);
 const common=pairs.filter(r=>r.sides.every(s=>s.status==='completed'));
 return {objective:o.id,teamCount,pairs:pairs.length,pairedNormalMatches:common.length,excludedPairs:pairs.length-common.length,
 conditions:[0,1].map(i=>{
  const sides=pairs.map(r=>r.sides[i]),normal=sides.filter(s=>s.status==='completed');
  const observed=sides.flatMap(s=>s.missions),settledNormal=normal.flatMap(s=>s.missions);
  return {policy:['P02','P04'][i],matchCounts:Object.fromEntries(['completed','pending','exception','failure'].map(s=>[s,sides.filter(x=>x.status===s).length])),
    allObserved:counts(observed),normalMatchesOnly:counts(settledNormal),
    pairedNormalOnly:counts(common.flatMap(p=>p.sides[i].missions))};
 }),
 paired:common.map(p=>({seed:p.scenario.seed,control:counts(p.sides[0].missions),treatment:counts(p.sides[1].missions)}))};
}));
if(git(['rev-parse','HEAD'])!==head||git(['status','--porcelain']))throw Error('worktree changed');
console.log(JSON.stringify({...base,summaries,rows},null,2));
if(rows.some(r=>r.sides.some(s=>s.status==='failure')))process.exitCode=1;
