import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {loadGraph} from '../../scripts/validate-graph.mjs';
import {generatePeriodicSchedule} from '../../engine/routing/periodic-schedule.mjs';
import {createRoutingEngine} from '../../engine/routing/earliest-arrival.mjs';
import {loadBoardInput} from '../../engine/phase4-baseline/board-input.mjs';
import {createBoardMatch} from '../../engine/phase4-baseline/board-match.mjs';
import {scheduleOptions,clock,starts,facilities,competitionStations,syntheticRegionConfig} from '../phase4-baseline/board-match/run.mjs';
import {makeTreatment,verifyTreatment} from './treatment.mjs';

const repo=fileURLToPath(new URL('../..',import.meta.url));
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
  const bytes=readFileSync(new URL('../../'+path,import.meta.url));
  if(createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex')!==sha)
    throw Error('input blob mismatch '+path);
}
const graph=loadGraph();
const hankyu=JSON.parse(readFileSync(new URL('../../data/keihan-3way/hankyu-service-patterns.json',import.meta.url),'utf8'));
const base=loadBoardInput({scheduleOptions,competitionStations});
const variants=[0,2,4,6].map(extra=>{
  const t=makeTreatment(graph,hankyu,extra);
  const trial=generatePeriodicSchedule(t.graph,t.hankyu,scheduleOptions);
  const check=verifyTreatment({input:base.input,manifest:base.manifest},trial,extra);
  createRoutingEngine(trial.input);
  return {extra,check,board:{...base,...trial}};
});
const layouts=[
  {id:'standard',starts,facilities},
  {id:'near-hankyu',starts:{runner:'hk_awaji',hunters:['hk_ibarakishi','hk_takatsukishi']},facilities:['hk_awaji','hk_ibarakishi','hk_takatsukishi']}
];
// Fixed before seeing match outcomes. No actual capture locations are claimed safe.
const seeds=[0,42,1024,65535,20261210],encounters=['verified','denied','unknown','verified','denied'];
const policies={runner:'P01',hunter:'P03'};
const rows=[];
for(const layout of layouts){
  const runs=variants.map(v=>createBoardMatch({board:v.board,clock,starts:layout.starts,facilities:layout.facilities,K:8,Q:16,policyByRole:policies,regionConfig:syntheticRegionConfig}));
  for(const teamCount of [2,3])for(const [i,seed] of seeds.entries()){
    const scenario={teamCount,seed,encounter:encounters[i]};
    const sides=variants.map((v,j)=>{
      const extra=v.extra;
      try{
        const match=runs[j](scenario),r=match.result;
        const status=r.timeline?.some(e=>e.kind==='settlement'&&e.status==='exception')?'exception':
          r.kind==='normal'?'completed':['review-required','blocked'].includes(r.kind)?'pending':'failure';
        // Retain raw result for replay and independent movement-metric definitions.
        return {extra,status,result:r};
      }catch(e){return {extra,status:'failure',error:{name:e.name,message:e.message}};}
    });
    rows.push({layout:layout.id,scenario,sides});
  }
}
const summaries=layouts.flatMap(l=>[2,3].map(teamCount=>{
  const group=rows.filter(r=>r.layout===l.id&&r.scenario.teamCount===teamCount);
  return {layout:l.id,teamCount,pairs:group.length,conditions:variants.map((v,i)=>{
    const sides=group.map(r=>r.sides[i]);
    const complete=sides.filter(s=>s.status==='completed');
    return {extra:v.extra,counts:Object.fromEntries(['completed','pending','exception','failure'].map(k=>[k,sides.filter(s=>s.status===k).length])),
      normalCaptureInnings:complete.reduce((n,s)=>n+s.result.innings.filter(i=>i.reason==='capture').length,0),
      normalCapInnings:complete.reduce((n,s)=>n+s.result.innings.filter(i=>i.reason==='cap').length,0),
      bothCompletedWithControl:group.filter(r=>r.sides[0].status==='completed'&&r.sides[i].status==='completed').length,
      differentResults:group.filter(r=>r.sides[0].result&&r.sides[i].result&&JSON.stringify(r.sides[0].result)!==JSON.stringify(r.sides[i].result)).length};
  })};
}));
if(git(['rev-parse','HEAD'])!==head||git(['status','--porcelain']))throw Error('worktree changed');
console.log(JSON.stringify({status:'unadopted synthetic pilot',head,expected,scheduleOptions,clock,policies,layouts,seeds,encounters,conditions:variants.map(v=>v.check),summaries,rows},null,2));
if(rows.some(r=>r.sides.some(s=>s.status==='failure')))process.exitCode=1;
