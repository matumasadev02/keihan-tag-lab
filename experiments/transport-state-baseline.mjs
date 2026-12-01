// Unadopted comparison for Issue #19; not the production routing engine.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import assert from "node:assert/strict";
const directory=process.argv[2]?resolve(process.argv[2]):new URL("../data/keihan-3way/",import.meta.url);
const read=name=>JSON.parse(readFileSync(typeof directory==="string"?resolve(directory,name):new URL(name,directory),"utf8"));

function compare(stations,rail,walk){
  const ids=stations.map(s=>s.id),index=new Map(ids.map((id,i)=>[id,i]));
  const pair=(a,b)=>JSON.stringify([a,b].sort());
  const jrPairs=new Set([["jr_takatsuki","jr_shimamoto"],["jr_shimamoto","jr_yamazaki"],["jr_yamazaki","jr_nagaokakyo"],["jr_nagaokakyo","jr_kyoto"]].map(x=>pair(...x)));
  const khPairs=new Set([["kh_yodoyabashi","kh_kitahama"],["kh_kitahama","kh_temmabashi"]].map(x=>pair(...x)));
  const local=e=>e.grade==="local",jr=e=>e.company==="jr"&&e.line==="jr_kyoto"&&e.grade==="rapid"&&jrPairs.has(pair(e.fromStationId,e.toStationId)),kh=e=>e.company==="keihan"&&e.line==="kh_main"&&e.grade==="semi_express"&&khPairs.has(pair(e.fromStationId,e.toStationId));
  // Hypothetical walking edges, NOT measured or proposed as adopted data.
  const synthetic=[{fromStationId:"kh_yodoyabashi",toStationId:"kh_kitahama",walkMinutes:10,distanceMeters:700},{fromStationId:"kh_kitahama",toStationId:"kh_temmabashi",walkMinutes:15,distanceMeters:1100}];
  // This comparison needs the named baseline stations; reject incompatible inputs explicitly.
  for(const id of ["jr_takatsuki","jr_kyoto","jr_osaka","kh_yodoyabashi","kh_kitahama","kh_temmabashi"]){
    if(!index.has(id))throw new Error(`missing baseline station: ${id}`);
  }
  const scenarios=[["all",rail,walk],["L",rail.filter(local),walk],["R",rail.filter(e=>local(e)||jr(e)),walk],["K",rail.filter(e=>local(e)||jr(e)||kh(e)),walk],["W1",rail.filter(e=>local(e)||jr(e)),[...walk,synthetic[0]]],["W2",rail.filter(e=>local(e)||jr(e)),[...walk,...synthetic]]];
  function metrics(name,re,we) {
    const n=ids.length,d=Array.from({length:n},(_,i)=>Array.from({length:n},(_,j)=>i===j?0:Infinity));
    for(const e of [...re,...we]){const i=index.get(e.fromStationId),j=index.get(e.toStationId),t=e.travelMinutes??e.walkMinutes;d[i][j]=d[j][i]=Math.min(d[i][j],t);}
    for(let k=0;k<n;k++)for(let i=0;i<n;i++)for(let j=0;j<n;j++)d[i][j]=Math.min(d[i][j],d[i][k]+d[k][j]);
    const vals=[];for(let i=0;i<n;i++)for(let j=i+1;j<n;j++)if(Number.isFinite(d[i][j]))vals.push(d[i][j]);vals.sort((a,b)=>a-b);
    const seen=new Set(),components=[];for(let i=0;i<n;i++){if(seen.has(i))continue;const group=ids.filter((_,j)=>Number.isFinite(d[i][j]));for(const id of group)seen.add(index.get(id));components.push(group.length);}
    const route=(a,b)=>Number.isFinite(d[index.get(a)][index.get(b)])?d[index.get(a)][index.get(b)]:null;
    return {name,rail:re.length,walk:we.length,components:components.sort((a,b)=>b-a),reachablePairs:vals.length,totalPairs:n*(n-1)/2,median:vals[Math.ceil(vals.length*.5)-1]??null,p90:vals[Math.ceil(vals.length*.9)-1]??null,max:vals.at(-1)??null,takatsukiKyoto:route("jr_takatsuki","jr_kyoto"),osakaKyoto:route("jr_osaka","jr_kyoto"),kitahamaTemmabashi:route("kh_kitahama","kh_temmabashi"),yodoyabashiKitahama:route("kh_yodoyabashi","kh_kitahama")};
  }
  const refs=rail.filter(e=>!local(e)).map(e=>{
    const ls=rail.filter(l=>local(l)&&l.company===e.company&&l.line===e.line);
    const same=ls.filter(l=>pair(l.fromStationId,l.toStationId)===pair(e.fromStationId,e.toStationId)).map(l=>l.travelMinutes);
    const dist=new Map([[e.fromStationId,0]]);
    for(let i=0;i<ids.length-1;i++)for(const l of ls){
      const a=l.fromStationId,b=l.toStationId,t=l.travelMinutes;
      dist.set(a,Math.min(dist.get(a)??Infinity,(dist.get(b)??Infinity)+t));
      dist.set(b,Math.min(dist.get(b)??Infinity,(dist.get(a)??Infinity)+t));
    }
    return {e,same,ref:dist.get(e.toStationId)??Infinity};
  });
  return {scenarios:scenarios.map(x=>metrics(...x)),reference:{noLocalPath:refs.filter(x=>!Number.isFinite(x.ref)).length,equalExist:refs.filter(x=>x.same.includes(x.e.travelMinutes)).length,slowerExist:refs.filter(x=>x.same.some(t=>t<x.e.travelMinutes)).length,slowerThanFastestLocalPath:refs.filter(x=>x.ref<x.e.travelMinutes).length}};
}

function earliestArrival({trips,walks=[],transfer},origin,destination,start){
  // Reference solver for finite, prevalidated synthetic trip timetables only.
  // Off-board context is station + arrival mode/platform. Fixed nonnegative
  // transfer costs and unrestricted waiting make earlier labels dominate.
  // Consecutive walk links are allowed only as a research assumption here;
  // production policy may require additional context and different labels.
  const q=[],best=new Map();
  const push=(state,t)=>{
    const k=JSON.stringify(state);
    if(t<(best.get(k)??Infinity)){best.set(k,t);q.push({state,t,k});}
  };
  push(["off",origin,"start",null],start);
  while(q.length){
    q.sort((a,b)=>b.t-a.t);
    const {state,t,k}=q.pop();
    if(best.get(k)!==t)continue;
    if(state[0]==="off"){
      const [,station,mode,platform]=state;
      if(station===destination)return t;
      for(let j=0;j<trips.length;j++){
        const trip=trips[j];
        for(let i=0;i<trip.stops.length-1;i++){
          const s=trip.stops[i],n=trip.stops[i+1];
          if(s.station===station&&s.board!==false&&s.dep>=t+transfer(mode,platform,s.platform)){
            push(["on",j,i+1],n.arr);
          }
        }
      }
      for(const w of walks){
        if(w.a===station)push(["off",w.b,"walk",null],t+w.minutes);
        if(w.b===station)push(["off",w.a,"walk",null],t+w.minutes);
      }
    }else{
      const [,j,i]=state,trip=trips[j],s=trip.stops[i];
      if(s.alight!==false)push(["off",s.station,"rail",s.platform],t);
      if(i+1<trip.stops.length)push(["on",j,i+1],trip.stops[i+1].arr);
    }
  }
  return null;
}

function toyCases(){
  const stop=(station,arr,dep,platform,flags={})=>({station,arr,dep,platform,...flags});
  const trip=(id,service,stops)=>({id,service,stops});
  const transfer=(mode,a,b)=>mode==="start"?0:mode==="walk"?2:a===b?1:3;
  const forward=trip("f0","s",[stop("A",0,0,"a"),stop("B",4,5,"p"),stop("C",9,9,"c")]);
  const fast0=trip("x0","x",[stop("B",5,5,"q"),stop("D",7,7,"d")]);
  const fast1=trip("x1","x",[stop("B",15,15,"q"),stop("D",17,17,"d")]);
  const reverse0=trip("r0","s",[stop("B",4,4,"p"),stop("A",8,8,"a")]);
  const reverse1=trip("r1","s",[stop("B",14,14,"p"),stop("A",18,18,"a")]);
  const restricted=trip("z0","z",[stop("A",0,0,"a"),stop("B",4,5,"p",{board:false,alight:false}),stop("C",9,9,"c")]);
  const solve=(trips,origin,dest,start=0,walks=[])=>earliestArrival({trips,walks,transfer},origin,dest,start);
  // Start at B at 4 after rail arrival by adding an inbound leg from E.
  const inbound=trip("e0","s",[stop("E",0,0,"e"),stop("B",4,4,"p")]);
  const withinDeadline=(arrival,deadline)=>arrival!==null&&arrival<=deadline;
  const short=trip("short","short",[stop("A",2,2,"a"),stop("B",4,4,"p")]);
  const longEarly=trip("long0","long",[stop("A",0,0,"a"),stop("B",4,5,"q"),stop("C",9,9,"c")]);
  const longLate=trip("long1","long",[stop("A",10,10,"a"),stop("B",14,15,"q"),stop("C",19,19,"c")]);
  return [
    ["same trip continuation includes scheduled dwell",solve([forward],"A","C"),9],
    ["different platform misses connection",solve([forward,fast0,fast1],"A","D"),17],
    ["same platform catches connection",solve([forward,{...fast0,stops:[stop("B",5,5,"p"),stop("D",7,7,"d")]}],"A","D"),7],
    ["same service but distinct trip requires new boarding",solve([inbound,reverse0,reverse1],"E","A"),18],
    ["non-alighting intermediate stop cannot be destination",solve([restricted],"A","B"),null],
    ["non-boarding intermediate stop cannot start ride",solve([restricted],"B","C"),null],
    ["walking arrival needs boarding buffer",solve([fast0,fast1],"E","D",0,[{a:"E",b:"B",minutes:4}]),17],
    ["deadline equality is arrival <= deadline",withinDeadline(solve([forward],"A","C"),9),true],
    ["boarding before deadline is insufficient",withinDeadline(solve([forward],"A","C"),8),false],
    ["unreachable does not satisfy deadline",withinDeadline(solve([forward],"A","C",1),9),false],
    ["missed last train remains unreachable",solve([forward],"A","C",1),null],
    ["parallel services cannot bypass a missed connection",solve([short,longEarly],"A","C",1),null],
    ["parallel services require a later valid connection",solve([short,longEarly,longLate],"A","C",1),19],
    ["consecutive walks are permitted in the reference assumption",solve([],"A","C",0,[{a:"A",b:"B",minutes:3},{a:"B",b:"C",minutes:4}]),7]
  ];
}

const stations=read("stations.json");
const baseline=compare(stations,read("rail-edges.json"),read("walk-edges.json"));
const isolated=compare(stations,[],[]).scenarios.filter(x=>["all","L","R","K"].includes(x.name));
for(const x of isolated){
  assert.equal(x.reachablePairs,0,`${x.name}: isolated graph`);
  assert.deepEqual([x.median,x.p90,x.max],[null,null,null],`${x.name}: empty statistics`);
}
assert.throws(()=>compare([],[],[]),/missing baseline station/);
const cases=toyCases();
for(const [name,actual,expected] of cases)assert.equal(actual,expected,name);
console.log(JSON.stringify({baseline,toyCases:cases.map(([name,actual,expected])=>({name,actual,expected})),passed:cases.length,staticBoundaryChecks:"passed"},null,2));
