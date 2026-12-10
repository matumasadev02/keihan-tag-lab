import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {createBoardMatch} from '../../../engine/phase4-baseline/board-match.mjs';
import {loadBoardInput} from '../../../engine/phase4-baseline/board-input.mjs';
import {summarizeMatch} from '../../hankyu-time-match-pilot/stagnation-metrics.mjs';
import {scheduleOptions,competitionStations,clock,starts,facilities,syntheticRegionConfig} from './run.mjs';

function measure(match, summarizeMatch){
 const r=match.result,check=(v,m)=>{if(!v)throw Error(m)};
 const status=r.timeline.some(e=>e.kind==="settlement"&&e.status==="exception")?"exception":r.kind==="normal"?"completed":["review-required","blocked"].includes(r.kind)?"pending":"failure";
 check(status!=="failure","unrecognized result");
 const {starts,clock,regionConfig}=match.manifest;
 const out=summarizeMatch({status,result:r},starts,match.scenario.teamCount,clock.T);
 let expected=0,known=0,unknown=0;
 const notices=[];
 for(const inn of r.boardInnings){
  const stop=r.timeline.find(e=>e.kind==="stop"&&e.inning===inn.inning).at;
  const slots=regionConfig.publicationOffsets.map(x=>inn.start+x).filter(x=>x<stop);
  check(JSON.stringify(inn.regionNotices.map(f=>f.slot))===JSON.stringify(slots),"notice time coverage");
  expected+=slots.length;
  for(const f of inn.regionNotices){
   check(Object.keys(f).sort().join(",")==="observedAt,region,slot,teamId"&&f.teamId===inn.runner,"public fields");
   if(f.region===null){check(f.observedAt===null,"unknown observation");unknown++;}
   else{check(Object.hasOwn(regionConfig.regions,f.region)&&f.observedAt===f.slot-regionConfig.observationDelaySeconds,"known observation");known++;}
   if(regionConfig.missingOffsets.includes(f.slot-inn.start))check(f.region===null,"missing leaked");
   notices.push({inning:inn.inning,...f});
  }
 }
 const normalInnings=r.innings.filter(i=>i.kind==="normal");
 return {...out,captures:normalInnings.filter(i=>i.reason==="capture").length,caps:normalInnings.filter(i=>i.reason==="cap").length,settled:normalInnings.length,expected,known,unknown,notices};
}

function aggregate(rows){
 const sum=(a,k)=>a.reduce((s,x)=>s+x[k],0);
 const roleStats=(a,role)=>{
  const xs=a.flatMap(s=>s.observed).filter(x=>x.role===role),n=xs.length;
  return {role,teamInnings:n,duration:sum(xs,"duration"),stationSeconds:sum(xs,"stationSeconds"),meanMaxStay:n?sum(xs,"maxStay")/n:null,rate300:n?xs.filter(x=>x.ge300).length/n:null,rate600:n?xs.filter(x=>x.ge600).length/n:null};
 };
 const stats=a=>({matches:a.length,counts:Object.fromEntries(["completed","pending","exception","failure"].map(k=>[k,a.filter(s=>s.status===k).length])),expected:sum(a,"expected"),known:sum(a,"known"),unknown:sum(a,"unknown"),settled:sum(a,"settled"),captures:sum(a,"captures"),caps:sum(a,"caps"),roles:["runner","hunter"].map(role=>roleStats(a,role))});
 const groups=[];
 for(const layout of ["standard","near-y"])for(const teamCount of [2,3]){
  const ps=rows.filter(p=>p.layout===layout&&p.scenario.teamCount===teamCount);
  if(ps.length!==5)throw Error("group size");
  const common=ps.filter(p=>p.sides.every(s=>s.metrics.status==="completed"));
  const paired=common.map(p=>{
   const [a,b]=p.sides.map(s=>s.metrics);
   return {seed:p.scenario.seed,captureRateDelta:b.captures/b.settled-a.captures/a.settled,capRateDelta:b.caps/b.settled-a.caps/a.settled,spreadDelta:b.fairness.spread-a.fairness.spread,rankChanged:JSON.stringify(a.fairness.rank)!==JSON.stringify(b.fairness.rank),roles:["runner","hunter"].map(role=>{
    const A=roleStats([a],role),B=roleStats([b],role);
    return {role,control:A,treatment:B,delta:Object.fromEntries(["meanMaxStay","rate300","rate600"].map(k=>[k,B[k]-A[k]]))};
   })};
  });
  groups.push({layout,teamCount,pairs:ps.length,pairedNormal:common.length,excluded:ps.length-common.length,conditions:[0,1].map(i=>({condition:["observed","all-missing"][i],all:stats(ps.map(p=>p.sides[i].metrics)),normal:stats(ps.map(p=>p.sides[i].metrics).filter(s=>s.status==="completed")),paired:stats(common.map(p=>p.sides[i].metrics))})),paired,meanCaptureRateDelta:paired.length?sum(paired,"captureRateDelta")/paired.length:null,meanCapRateDelta:paired.length?sum(paired,"capRateDelta")/paired.length:null,meanSpreadDelta:paired.length?sum(paired,"spreadDelta")/paired.length:null,meanPairedRoleDelta:["runner","hunter"].map(role=>({role,...Object.fromEntries(["meanMaxStay","rate300","rate600"].map(k=>[k,paired.length?paired.reduce((n,p)=>n+p.roles.find(r=>r.role===role).delta[k],0)/paired.length:null]))}))});
 }
 return groups;
}

function selfTest(){
 const make=(status,captures=0)=>({status,expected:2,known:status==="completed"?1:0,unknown:status==="completed"?1:2,settled:2,captures,caps:2-captures,observed:[{role:"runner",duration:10,stationSeconds:5,maxStay:5,ge300:false,ge600:false},{role:"hunter",duration:10,stationSeconds:2,maxStay:2,ge300:false,ge600:false}],fairness:status==="completed"?{spread:0,rank:"tie"}:null});
 const rows=["standard","near-y"].flatMap(layout=>[2,3].flatMap(teamCount=>[0,42,1024,65535,20261210].map(seed=>({layout,scenario:{teamCount,seed},sides:[{metrics:make("completed")},{metrics:make(seed===0?"pending":"completed",1)}]}))));
 const groups=aggregate(rows);
 if(groups.length!==4||groups.some(g=>g.pairedNormal!==4||g.excluded!==1||g.meanCaptureRateDelta!==0.5||g.conditions[1].all.counts.pending!==1||g.conditions[1].normal.matches!==4||g.conditions[1].all.roles[0].role!=="runner"||g.meanPairedRoleDelta.length!==2||g.meanPairedRoleDelta.some(r=>r.meanMaxStay!==0||r.rate300!==0||r.rate600!==0)))throw Error("aggregate test");
 const sample={manifest:{starts:{runner:"a",hunters:["b","c"]},clock:{T:1800},regionConfig:{publicationOffsets:[100,200],observationDelaySeconds:30,regions:{g:["a"]},missingOffsets:[200]}},scenario:{teamCount:2},result:{kind:"review-required",timeline:[{kind:"stop",inning:"i",at:300}],innings:[],boardInnings:[{inning:"i",runner:"A",start:0,regionNotices:[{slot:100,teamId:"A",region:"g",observedAt:70},{slot:200,teamId:"A",region:null,observedAt:null}]}]}};
 const stub=()=>({status:"pending",observed:[],fairness:null});
 const m=measure(sample,stub);
 if(m.known!==1||m.unknown!==1||m.expected!==2)throw Error("notice count");
 let reject=false;try{measure({...sample,result:{...sample.result,boardInnings:[{...sample.result.boardInnings[0],regionNotices:[sample.result.boardInnings[0].regionNotices[0],{slot:200,teamId:"A",region:"g",observedAt:170}]}]}},stub);}catch{reject=true;}if(!reject)throw Error("missing leak not detected");
 return {tests:3,passed:3};
}

const args=process.argv.slice(2);
if(args.length>1||args.some(x=>!['--self-test','--early'].includes(x)))throw Error('usage: node paired-region-missing.mjs [--self-test|--early]');
if(args[0]==='--self-test'){console.log(JSON.stringify(selfTest()));process.exit(0);}
const cwd=fileURLToPath(new URL('../../..',import.meta.url));
const git=args=>execFileSync('git',args,{cwd,encoding:'utf8'}).trim();
const head=git(['rev-parse','HEAD']);
if(git(['status','--porcelain']))throw Error('clean worktree required');
const board=loadBoardInput({scheduleOptions,competitionStations});
const layouts=[{id:'standard',starts,facilities},{id:'near-y',starts:{runner:'kh_yodoyabashi',hunters:['kh_temmabashi','hk_osaka_umeda']},facilities:['kh_yodoyabashi','kh_temmabashi','hk_osaka_umeda','kh_kitahama']}];
const seeds=[0,42,1024,65535,20261210],encounters=['verified','denied','verified','unknown','verified'];
const observed=args[0]==='--early'?{...syntheticRegionConfig,publicationOffsets:[300,600]}:syntheticRegionConfig;
const configs=[observed,{...observed,missingOffsets:[...observed.publicationOffsets]}];
const policies={runner:'P01',hunter:'P03'};
const rows=[];
for(const l of layouts){
 const runs=configs.map(regionConfig=>createBoardMatch({board,clock,starts:l.starts,facilities:l.facilities,K:8,Q:16,policyByRole:policies,regionConfig}));
 for(const teamCount of [2,3])for(const [i,seed] of seeds.entries()){
  const scenario={teamCount,seed,encounter:encounters[i]};
  const sides=runs.map((run,j)=>{
   const condition=['observed','all-missing'][j];
   try{const match=run(scenario);return {condition,metrics:measure(match,summarizeMatch),match};}
   catch(e){return {condition,metrics:{status:'failure',expected:0,known:0,unknown:0,settled:0,captures:0,caps:0,observed:[],fairness:null},error:{name:e.name,message:e.message}};}
  });
  rows.push({layout:l.id,scenario,sides});
 }
}
const groups=aggregate(rows);
if(git(['rev-parse','HEAD'])!==head||git(['status','--porcelain']))throw Error('worktree changed');
console.log(JSON.stringify({version:1,status:'unadopted synthetic region missing comparison',head,publicationWindow:args[0]==='--early'?'early':'late',sourceHashes:board.sourceHashes,clock,scheduleOptions,policies,layouts,seeds,encounters,configs,groups,rows},null,2));
if(rows.some(p=>p.sides.some(s=>s.metrics.status==='failure')))process.exitCode=1;
