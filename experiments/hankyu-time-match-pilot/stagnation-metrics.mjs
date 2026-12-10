import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
function stayMetrics(inn,stop,starts){
 const check=(v,m)=>{if(!v)throw Error(m)};
 const tick=x=>Number.isSafeInteger(x)&&x>=0,teams=[inn.runner,...inn.hunters],off=p=>["station","waiting","transfer"].includes(p.mode);
 check(tick(inn.start)&&tick(stop)&&stop>=inn.start&&new Set(teams).size===teams.length,"inning bounds");
 const states=Object.fromEntries(teams.map((t,i)=>[t,{position:{mode:"station",stationId:i?starts.hunters[i-1]:starts.runner},since:inn.start,segments:[],last:inn.start}]));
 let last=inn.start;
 for(const e of inn.events){
  check(tick(e.at)&&e.at>=last&&e.at<=stop,"event order");last=e.at;
  if(!e.team)continue;
  const s=states[e.team],p=e.position;check(s&&p&&["action","complete","missed-transfer"].includes(e.kind),"event shape");
  check(["station","waiting","transfer","walking","on-train"].includes(p.mode),"position mode");
  const a=s.position,old=off(a)?a.stationId:null,next=off(p)?p.stationId:null;
  check(old!==undefined&&next!==undefined,"station id");
  if(old!==next){
   if(old!==null)s.segments.push({station:old,start:s.since,end:e.at,seconds:e.at-s.since});
   if(next!==null)s.since=e.at;
  }
  s.position=p;s.last=e.at;
 }
 check(last===stop&&["cap","safety","capture-receipt"].includes(inn.events.at(-1)?.kind),"stop marker");
 return teams.map(t=>{
  const s=states[t];if(off(s.position))s.segments.push({station:s.position.stationId,start:s.since,end:stop,seconds:stop-s.since});
  const segments=s.segments.filter(x=>x.seconds>0),duration=stop-inn.start,stationSeconds=segments.reduce((n,x)=>n+x.seconds,0);
  check(stationSeconds<=duration,"station duration");
  return {team:t,role:t===inn.runner?"runner":"hunter",duration,stationSeconds,maxStay:Math.max(0,...segments.map(x=>x.seconds)),ge300:segments.some(x=>x.seconds>=300),ge600:segments.some(x=>x.seconds>=600),segments};
 });
}

export function summarizeMatch(side,starts,teamCount,T){
 const check=(v,m)=>{if(!v)throw Error(m)};
 if(!side.result){check(side.status==="failure","missing result");return {status:side.status,observed:[],fairness:null};}
 const r=side.result,observed=[];
 const status=r.timeline.some(e=>e.kind==="settlement"&&e.status==="exception")?"exception":r.kind==="normal"?"completed":["review-required","blocked"].includes(r.kind)?"pending":"failure";
 check(status===side.status,"status mismatch");
 check(new Set(r.boardInnings.map(i=>i.inning)).size===r.boardInnings.length,"duplicate innings");
 for(const i of r.boardInnings){
  const stops=r.timeline.filter(e=>e.kind==="stop"&&e.inning===i.inning);
  check(stops.length===1&&i.hunters.length===teamCount-1,"stop or role mismatch");
  observed.push(...stayMetrics(i,stops[0].at,starts).map(x=>({...x,inning:i.inning})));
 }
 let fairness=null;
 if(status==="completed"){
  const teams=teamCount===2?["A","B"]:["A","B","C"];
  const rows=teams.map(team=>({team,runnerCount:0,hunterCount:0,runnerNumerator:0,hunterNumerator:0}));
  check(r.innings.length===r.boardInnings.length&&r.innings.length>0,"normal match incomplete");
  for(const i of r.innings){
   check(i.kind==="normal"&&i.T===T&&Number.isSafeInteger(i.L)&&i.L>=0&&i.L<=T&&teams.includes(i.runner),"settled inning");
   const a=rows.find(x=>x.team===i.runner);a.runnerCount++;a.runnerNumerator+=i.L;
   for(const b of rows.filter(x=>x.team!==i.runner)){
    b.hunterCount++;
    if(teamCount===2)b.hunterNumerator+=T-i.L;
   }
  }
  const n=rows[0].runnerCount;
  check(n>0&&rows.every(x=>x.runnerCount===n&&x.hunterCount===(teamCount-1)*n),"role counts");
  if(teamCount===3){
   check(r.scoreUnitDenominator===2*T,"score unit");
   for(const b of rows){
    const a=BigInt(r.runnerTotals[b.team]),h=BigInt(r.hunterTotals[b.team]);
    check(a===16n*BigInt(b.runnerNumerator)&&h>=0n,"runner total mismatch");
    b.runnerNumerator=Number(a);b.hunterNumerator=Number(h);
    check(Number.isSafeInteger(b.runnerNumerator)&&Number.isSafeInteger(b.hunterNumerator),"score overflow");
   }
  }
  const denominator=teamCount===2?2*T*n:2*(2*T)*2*n;
  for(const b of rows)b.roleMeanNumerator=teamCount===2?b.runnerNumerator+b.hunterNumerator:2*b.runnerNumerator+b.hunterNumerator;
  const nums=rows.map(b=>b.roleMeanNumerator);
  const rank=teamCount===2?r.winner:r.rankGroups;
  check(rank!==null&&rank!==undefined,"rank missing");
  fairness={teams:rows,rank,scoreUnit:teamCount===2?"normalized K=1":"points K=8 Q=16",roleMeanDenominator:denominator,spreadNumerator:Math.max(...nums)-Math.min(...nums),spread:(Math.max(...nums)-Math.min(...nums))/denominator};
 }
 return {status,observed,fairness};
}

function analyze(data){
 const check=(v,m)=>{if(!v)throw Error(m)};
 const seeds=[0,42,1024,65535,20261210],extras=[0,2,4,6],encounters=["verified","denied","unknown","verified","denied"],layouts=["standard","near-hankyu"];
 check(data.status==="unadopted synthetic pilot"&&/^[a-f0-9]{40}$/.test(data.head)&&data.clock?.T===1800&&data.rows.length===20,"pilot shape");
 check(data.policies?.runner==="P01"&&data.policies?.hunter==="P03","policy");
 const seen=new Set(),rows=data.rows.map(r=>{
  const {teamCount,seed,encounter}=r.scenario,k=JSON.stringify([r.layout,teamCount,seed]);
  check(layouts.includes(r.layout)&&[2,3].includes(teamCount)&&seeds.includes(seed)&&encounter===encounters[seeds.indexOf(seed)]&&!seen.has(k),"pair key");seen.add(k);
  const starts=data.layouts.find(l=>l.id===r.layout)?.starts;
  check(starts&&typeof starts.runner==="string"&&starts.hunters?.length===2,"start layout");
  check(r.sides.length===4,"side count");
  return {layout:r.layout,scenario:r.scenario,sides:r.sides.map((s,i)=>{check(s.extra===extras[i],"condition order");return {extra:s.extra,...summarizeMatch(s,starts,teamCount,data.clock.T)};})};
 });
 const stats=(obs,role)=>{
  const a=obs.filter(x=>x.role===role),n=a.length,total=k=>a.reduce((s,x)=>s+x[k],0);
  return {role,teamInnings:n,duration:total("duration"),stationSeconds:total("stationSeconds"),maxStaySum:total("maxStay"),ge300:a.filter(x=>x.ge300).length,ge600:a.filter(x=>x.ge600).length,meanMaxStay:n?total("maxStay")/n:null,rate300:n?a.filter(x=>x.ge300).length/n:null,rate600:n?a.filter(x=>x.ge600).length/n:null};
 };
 const groups=layouts.flatMap(layout=>[2,3].map(teamCount=>{
  const ps=rows.filter(r=>r.layout===layout&&r.scenario.teamCount===teamCount);check(ps.length===5,"group count");
  return {layout,teamCount,pairs:ps.length,conditions:extras.map((extra,i)=>{
   const all=ps.map(p=>p.sides[i]),normal=all.filter(s=>s.status==="completed"),common=ps.filter(p=>p.sides[0].status==="completed"&&p.sides[i].status==="completed");
   const paired=common.map(p=>({seed:p.scenario.seed,spreadDelta:p.sides[i].fairness.spread-p.sides[0].fairness.spread,roles:["runner","hunter"].map(role=>{
    const a=stats(p.sides[0].observed,role),b=stats(p.sides[i].observed,role);
    return {role,control:a,treatment:b,delta:Object.fromEntries(["meanMaxStay","rate300","rate600"].map(k=>[k,b[k]-a[k]]))};
   })}));
   return {extra,counts:Object.fromEntries(["completed","pending","exception","failure"].map(k=>[k,all.filter(s=>s.status===k).length])),observed:["runner","hunter"].map(role=>stats(all.flatMap(s=>s.observed),role)),normal:["runner","hunter"].map(role=>stats(normal.flatMap(s=>s.observed),role)),pairedNormal:common.length,excluded:ps.length-common.length,paired,meanSpreadDelta:paired.length?paired.reduce((n,p)=>n+p.spreadDelta,0)/paired.length:null,meanPairedRoleDelta:["runner","hunter"].map(role=>({role,...Object.fromEntries(["meanMaxStay","rate300","rate600"].map(k=>[k,paired.length?paired.reduce((n,p)=>n+p.roles.find(r=>r.role===role).delta[k],0)/paired.length:null]))}))};
  })};
 }));
 return {version:1,sourceHead:data.head,sourceMatches:rows.length*4,groups,rows};
}

function selfTest(){
 const eq=(a,b)=>{if(JSON.stringify(a)!==JSON.stringify(b))throw Error("test mismatch "+JSON.stringify(a))};
 const starts={runner:"x",hunters:["y","z"]};
 const inn={start:0,runner:"A",hunters:["B"],events:[{at:0,team:"A",kind:"action",position:{mode:"waiting",stationId:"x",until:200}},{at:200,team:"A",kind:"complete",position:{mode:"station",stationId:"x",readyAt:200}},{at:200,team:"A",kind:"action",position:{mode:"waiting",stationId:"x",until:400}},{at:400,team:"A",kind:"complete",position:{mode:"station",stationId:"x",readyAt:400}},{at:400,team:"A",kind:"action",position:{mode:"walking",fromStationId:"x",toStationId:"z",arrivalAt:500}},{at:500,team:"A",kind:"complete",position:{mode:"station",stationId:"z",readyAt:500}},{at:700,kind:"cap"}]};
 const [a,b]=stayMetrics(inn,700,starts);eq([a.stationSeconds,a.maxStay,a.ge300,a.ge600,b.maxStay,b.ge600],[600,400,true,false,700,true]);
 const truncated=stayMetrics({...inn,events:[...inn.events.slice(0,5),{at:450,kind:"safety"}]},450,starts);eq([truncated[0].stationSeconds,truncated[0].maxStay],[400,400]);
 const make=(runner,hunters,L)=>({kind:"normal",runner,hunters,T:1800,L});
 const pair={status:"completed",result:{kind:"normal",boardInnings:[{...inn,inning:"i1"},{...inn,inning:"i2",runner:"B",hunters:["A"],events:[{at:700,kind:"cap"}]}],timeline:[{kind:"stop",inning:"i1",at:700},{kind:"stop",inning:"i2",at:700}],innings:[make("A",["B"],900),make("B",["A"],1800)],winner:"B"}};
 const p=summarizeMatch(pair,starts,2,1800);eq([p.fairness.teams.map(t=>t.roleMeanNumerator),p.fairness.roleMeanDenominator,p.fairness.spread],[[900,2700],3600,0.5]);
 const three={status:"completed",result:{kind:"normal",boardInnings:["A","B","C"].map((runner,i)=>({inning:"i"+i,runner,hunters:["A","B","C"].filter(t=>t!==runner),start:0,events:[{at:700,kind:"cap"}]})),timeline:[0,1,2].map(i=>({kind:"stop",inning:"i"+i,at:700})),innings:["A","B","C"].map(r=>make(r,["A","B","C"].filter(t=>t!==r),1800)),scoreUnitDenominator:3600,runnerTotals:{A:"28800",B:"28800",C:"28800"},hunterTotals:{A:"0",B:"0",C:"0"},rankGroups:[["A","B","C"]]}};
 const t=summarizeMatch(three,starts,3,1800);eq([t.fairness.teams[0].roleMeanNumerator,t.fairness.roleMeanDenominator,t.fairness.spread],[57600,14400,0]);
 const pending=summarizeMatch({...pair,status:"pending",result:{...pair.result,kind:"review-required"}},starts,2,1800);eq(pending.fairness,null);
 return {tests:5,passed:5};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
const args=process.argv.slice(2);
if(args.length!==1)throw Error('usage: node stagnation-metrics.mjs <pilot.json|--self-test>');
if(args[0]==='--self-test')console.log(JSON.stringify(selfTest()));
else {const bytes=readFileSync(args[0]);console.log(JSON.stringify({...analyze(JSON.parse(bytes)),sourceSha256:createHash('sha256').update(bytes).digest('hex')},null,2));}
}
