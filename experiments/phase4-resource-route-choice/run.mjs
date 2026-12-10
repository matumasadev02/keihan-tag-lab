import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {createRoutingEngine} from '../../engine/routing/earliest-arrival.mjs';
import {loadBoardInput} from '../../engine/phase4-baseline/board-input.mjs';
import {scheduleOptions,competitionStations} from '../phase4-baseline/board-match/run.mjs';

function choose(fast,local,penalty){
 if(fast===null){if(local!==null)throw Error("subset violation");return "unreachable";}
 if(local===null)return "no-local-comparator";
 if(fast>local)throw Error("subset arrival violation");
 if(fast===local)return "local-no-loss";
 const benefit=local-fast;
 return penalty<benefit?"faster":penalty===benefit?"tie":"local";
}

function compare(board,engine){
 const input=board.input,localIds=new Set(board.manifest.directions.filter(d=>d.grade==="local").map(d=>d.serviceId));
 const all=engine(input),local=engine({...input,trips:input.trips.filter(t=>localIds.has(t.serviceId))});
 const origins=["jr_takatsuki","jr_kyoto","jr_osaka","kh_yodoyabashi","hk_awaji","hk_takatsukishi"],starts=[300,2450,4600],penalties=[0,120,300,600,900],rows=[];
 if(input.stations.length!==59||board.manifest.directions.length!==42||!origins.every(s=>input.stations.includes(s)))throw Error("input scope");
 for(const origin of origins)for(const startTime of starts){
  const destinations=input.stations.filter(s=>s!==origin),deadline=startTime+1800;
  const a=all.earliestArrivals({origin,startTime,deadline},destinations),b=local.earliestArrivals({origin,startTime,deadline},destinations);
  for(const destination of destinations){
   const fast=a.has(destination)?a.get(destination)-startTime:null,free=b.has(destination)?b.get(destination)-startTime:null;
   const choices=penalties.map(p=>choose(fast,free,p));
   if(choices.some((x,i)=>i&&choices[i-1]==="local"&&x!=="local"))throw Error("monotonicity");
   rows.push({origin,startTime,destination,fast,local:free,choices});
  }
 }
 const categories=["unreachable","no-local-comparator","local-no-loss","faster","tie","local"];
 const summary=penalties.map((penalty,i)=>({penalty,...Object.fromEntries(categories.map(k=>[k,rows.filter(r=>r.choices[i]===k).length]))}));
 const both=rows.filter(r=>r.fast!==null&&r.local!==null);
 return {origins,starts,penalties,queries:rows.length,common:both.length,localTripCount:input.trips.filter(t=>localIds.has(t.serviceId)).length,summary,rows};
}

function selfTest(){
 const cases=[[null,null,0,"unreachable"],[10,null,0,"no-local-comparator"],[10,10,600,"local-no-loss"],[10,20,0,"faster"],[10,20,10,"tie"],[10,20,11,"local"]];
 for(const [a,b,p,w] of cases)if(choose(a,b,p)!==w)throw Error("choice test");
 let reject=false;try{choose(20,10,0);}catch{reject=true;}if(!reject)throw Error("subset test");return {tests:7,passed:7};
}

const args=process.argv.slice(2);
if(args.length>1||args.some(x=>x!=='--self-test'))throw Error('usage: node run.mjs [--self-test]');
if(args[0]==='--self-test'){console.log(JSON.stringify(selfTest()));process.exit(0);}
const cwd=fileURLToPath(new URL('../..',import.meta.url));
const git=args=>execFileSync('git',args,{cwd,encoding:'utf8'}).trim();
const head=git(['rev-parse','HEAD']);
if(git(['status','--porcelain']))throw Error('clean worktree required');
const expected={
  "data/keihan-3way/stations.json": "3ea50316c987e6c33746fc77c18bd094747fb7d9",
  "data/keihan-3way/rail-edges.json": "efb6d6465d26d7877e9524a57683ff75072cc0c2",
  "data/keihan-3way/walk-edges.json": "8eb32b9a39f2e6f812efb4a2afefd2d4987bb393",
  "data/keihan-3way/hankyu-service-patterns.json": "7fe17fbc05a1968a7877ef71472e71c02483640f"
};
for(const [p,sha] of Object.entries(expected)){
 const b=readFileSync(new URL('../../'+p,import.meta.url));
 if(createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex')!==sha)throw Error('input blob mismatch');
}
const board=loadBoardInput({scheduleOptions,competitionStations});
const result=compare(board,createRoutingEngine);
if(git(['rev-parse','HEAD'])!==head||git(['status','--porcelain']))throw Error('worktree changed');
console.log(JSON.stringify({head,expected,sourceHashes:board.sourceHashes,scheduleOptions,status:'unadopted synthetic two-candidate choice',...result},null,2));
