// Post-process existing pilot logs. No rerun or adopted rule.
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
function inningMetrics(inn,stop){
  const ok=(v,m)=>{if(!v)throw Error(m)};
  const tick=x=>Number.isSafeInteger(x)&&x>=0;
  const teams=[inn.runner,...inn.hunters];
  ok(tick(inn.start)&&tick(stop)&&stop>=inn.start&&new Set(teams).size===teams.length,"inning bounds/teams");
  const modes=["station","waiting","transfer","walking","on-train"];
  const targetTrip=p=>{
    const [direction]=JSON.parse(p.tripId);
    const [service]=JSON.parse(direction);
    const [kind,id]=JSON.parse(service);
    return kind==="explicit"&&["hk_local_umeda_takatsuki","hk_local_tengachaya_takatsuki"].includes(id);
  };
  const metrics=Object.fromEntries(teams.map(team=>[team,{team,role:team===inn.runner?"runner":"hunter",duration:stop-inn.start,station:0,waiting:0,transfer:0,walking:0,"on-train":0,targetRideSeconds:0,boardings:0,targetBoardings:0,railLegStarts:0,targetLegStarts:0,walkStarts:0,walkCompletions:0,railCompletions:0,missedTransfers:0,unfinishedActions:0}]));
  const states=Object.fromEntries(teams.map(t=>[t,{mode:"station",at:inn.start}]));
  let last=inn.start;
  function flush(t,at){
    const s=states[t],m=metrics[t];
    ok(at>=s.at&&at<=stop,"invalid state interval");
    if(s.mode!=="station")ok(at<=s.due,"unlogged completion");
    const dt=at-s.at;m[s.mode]+=dt;
    if(s.mode==="on-train"&&s.target)m.targetRideSeconds+=dt;
  }
  function set(t,p,at){
    ok(p&&modes.includes(p.mode),"unknown position");
    const due=p.mode==="station"?undefined:p.mode==="waiting"?p.until:p.mode==="transfer"?p.readyAt:p.arrivalAt;
    if(p.mode!=="station")ok(tick(due)&&due>at,"nonpositive action duration");
    states[t]={mode:p.mode,at,due,...(p.mode==="on-train"?{target:targetTrip(p),trip:p.tripId,to:p.toStationId}:p.mode==="walking"?{to:p.toStationId}:{})};
  }
  for(const e of inn.events){
    ok(tick(e.at)&&e.at>=last&&e.at<=stop,"event order");last=e.at;
    if(!e.team){ok(["safety","cap","capture-receipt","synthetic-report"].includes(e.kind),"unknown global event");continue;}
    const t=e.team,m=metrics[t],s=states[t];
    ok(m&&s,"unknown team");flush(t,e.at);
    if(e.kind==="action"){
      ok(s.mode==="station"&&["waiting","walking","on-train"].includes(e.position?.mode),"invalid action transition");
      set(t,e.position,e.at);
      if(e.position.mode==="on-train"){m.boardings++;m.railLegStarts++;if(states[t].target){m.targetBoardings++;m.targetLegStarts++;}}
      if(e.position.mode==="walking")m.walkStarts++;
    }else if(e.kind==="missed-transfer"){
      ok(s.mode==="station"&&e.position?.mode==="transfer","invalid missed transfer");
      set(t,e.position,e.at);m.missedTransfers++;
    }else if(e.kind==="complete"){
      ok(s.mode!=="station"&&s.due===e.at,"completion mismatch");
      if(e.mode==="rail-continue"){
        ok(s.mode==="on-train"&&e.position?.mode==="on-train"&&e.position.tripId===s.trip&&e.position.fromStationId===s.to,"invalid continuation");
        m.railCompletions++;set(t,e.position,e.at);m.railLegStarts++;if(states[t].target)m.targetLegStarts++;
      }else{
        ok(e.mode===s.mode&&e.position?.mode==="station","invalid completion transition");
        if(s.mode==="walking"){ok(e.position.stationId===s.to,"walk destination");m.walkCompletions++;}
        if(s.mode==="on-train"){ok(e.position.stationId===s.to,"rail destination");m.railCompletions++;}
        set(t,e.position,e.at);
      }
    }else throw Error("unknown team event "+e.kind);
  }
  ok(last===stop&&["cap","safety","capture-receipt"].includes(inn.events.at(-1)?.kind),"missing stop marker");
  for(const t of teams){
    flush(t,stop);const s=states[t],m=metrics[t];
    if(s.mode!=="station")m.unfinishedActions++;
    ok(modes.reduce((n,k)=>n+m[k],0)===m.duration,"duration conservation");
    ok(m.targetRideSeconds<=m["on-train"]&&m.railCompletions<=m.railLegStarts&&m.walkCompletions<=m.walkStarts,"count conservation");
  }
  return Object.values(metrics);
}

function analyze(data){
  const ok=(v,m)=>{if(!v)throw Error(m)};
  const expected=["standard","near-hankyu"],seeds=[0,42,1024,65535,20261210],extras=[0,2,4,6],encounters=["verified","denied","unknown","verified","denied"],key=r=>JSON.stringify([r.layout,r.scenario.teamCount,r.scenario.seed]);
  ok(data.status==="unadopted synthetic pilot"&&/^[0-9a-f]{40}$/.test(data.head)&&Array.isArray(data.rows)&&data.rows.length===20,"pilot shape");
  ok(data.policies?.runner==="P01"&&data.policies?.hunter==="P03"&&JSON.stringify(data.seeds)===JSON.stringify(seeds)&&JSON.stringify(data.encounters)===JSON.stringify(encounters),"pilot conditions");
  const seen=new Set(),rows=[];
  for(const r of data.rows){
    const {teamCount,seed,encounter}=r.scenario;ok(expected.includes(r.layout)&&[2,3].includes(teamCount)&&seeds.includes(seed)&&encounter===encounters[seeds.indexOf(seed)]&&!seen.has(key(r)),"pair key");seen.add(key(r));
    ok(Array.isArray(r.sides)&&r.sides.length===4,"side count");
    const sides=r.sides.map((s,i)=>{
      ok(s.extra===extras[i]&&["completed","pending","exception","failure"].includes(s.status),"side condition");
      const result=s.result;
      if(!result){ok(s.status==="failure","missing result");return {extra:s.extra,status:s.status,observations:[],rank:null,actions:null};}
      const status=result.timeline?.some(e=>e.kind==="settlement"&&e.status==="exception")?"exception":result.kind==="normal"?"completed":["review-required","blocked"].includes(result.kind)?"pending":"failure";
      ok(status===s.status,"status mismatch");
      const observations=[],inns=result.boardInnings;
      ok(Array.isArray(inns)&&new Set(inns.map(i=>i.inning)).size===inns.length,"inning log shape");
      for(const inn of inns){
        const starts=result.timeline.filter(e=>e.kind==="start"&&e.inning===inn.inning),stops=result.timeline.filter(e=>e.kind==="stop"&&e.inning===inn.inning);
        ok(starts.length===1&&starts[0].at===inn.start&&stops.length===1&&inn.hunters.length===teamCount-1,"inning timeline");
        observations.push(...inningMetrics(inn,stops[0].at).map(o=>({...o,inning:inn.inning})));
      }
      const rank=s.status==="completed"?(teamCount===2?result.winner:result.rankGroups):null;
      ok(s.status!=="completed"||rank!==null&&rank!==undefined,"normal rank missing");
      const actions=inns.map(inn=>[inn.inning,inn.runner,inn.events.filter(e=>["action","missed-transfer","complete"].includes(e.kind)).map(e=>[e.team,e.kind,e.actionId??null,e.mode??null,e.position])]);
      return {extra:s.extra,status:s.status,observations,rank,actions};
    });
    rows.push({layout:r.layout,scenario:r.scenario,sides});
  }
  const fields=["duration","station","waiting","transfer","walking","on-train","targetRideSeconds","boardings","targetBoardings","railLegStarts","targetLegStarts","walkStarts","walkCompletions","railCompletions","missedTransfers","unfinishedActions"];
  function totals(obs){return Object.fromEntries(fields.map(k=>[k,obs.reduce((n,o)=>n+o[k],0)]));}
  const groups=expected.flatMap(layout=>[2,3].map(teamCount=>{
    const pairs=rows.filter(r=>r.layout===layout&&r.scenario.teamCount===teamCount);ok(pairs.length===5,"group size");
    return {layout,teamCount,pairs:pairs.length,conditions:extras.map((extra,i)=>{
      const selected=pairs.filter(p=>p.sides[0].status==="completed"&&p.sides[i].status==="completed");
      const paired=selected.map(p=>({
        seed:p.scenario.seed,roles:["runner","hunter"].map(role=>{
          const a=p.sides[0].observations.filter(o=>o.role===role),b=p.sides[i].observations.filter(o=>o.role===role);
          const A=totals(a),B=totals(b);
          return {role,controlTeamInnings:a.length,treatmentTeamInnings:b.length,control:A,treatment:B,delta:Object.fromEntries(fields.map(k=>[k,B[k]-A[k]]))};
        })
      }));
      const all=pairs.flatMap(p=>p.sides[i].observations),normal=pairs.filter(p=>p.sides[i].status==="completed").flatMap(p=>p.sides[i].observations);
      return {extra,counts:Object.fromEntries(["completed","pending","exception","failure"].map(k=>[k,pairs.filter(p=>p.sides[i].status===k).length])),
        allObservedTeamInnings:all.length,allObservedTotals:totals(all),normalTeamInnings:normal.length,normalTotals:totals(normal),
        pairedNormalMatches:selected.length,excludedPairs:pairs.length-selected.length,
        statusChanges:pairs.filter(p=>p.sides[0].status!==p.sides[i].status).length,
        rankChangesAmongBothNormal:selected.filter(p=>JSON.stringify(p.sides[0].rank)!==JSON.stringify(p.sides[i].rank)).length,
        actionTraceChangesAmongBothNormal:selected.filter(p=>JSON.stringify(p.sides[0].actions)!==JSON.stringify(p.sides[i].actions)).length,
        paired,meanPairedDeltaByRole:["runner","hunter"].map(role=>({role,matches:selected.length,mean:Object.fromEntries(fields.map(k=>[k,selected.length?paired.reduce((n,p)=>n+p.roles.find(r=>r.role===role).delta[k],0)/selected.length:null]))}))};
    })};
  }));
  return {version:1,sourceHead:data.head,sourceMatches:rows.length*4,groups};
}

function selfTest(){
 const eq=(a,b,label)=>{if(JSON.stringify(a)!==JSON.stringify(b))throw Error(label+": "+JSON.stringify(a))};
 const trip=JSON.stringify([JSON.stringify([JSON.stringify(["explicit","hk_local_umeda_takatsuki"]),"outbound"]),0]);
 const station=(id,at)=>({mode:"station",stationId:id,readyAt:at});
 const ride=(from,to,end)=>({mode:"on-train",tripId:trip,fromStationId:from,toStationId:to,arrivalAt:end});
 const inn={inning:"i1",start:100,runner:"A",hunters:["B"],events:[
 {at:100,team:"A",kind:"action",position:{mode:"waiting",stationId:"x",until:110}},
 {at:100,team:"B",kind:"action",position:{mode:"walking",linkId:"w",fromStationId:"x",toStationId:"y",arrivalAt:140}},
 {at:110,team:"A",kind:"complete",mode:"waiting",position:station("x",110)},
 {at:110,team:"A",kind:"action",position:ride("x","y",120)},
 {at:120,team:"A",kind:"complete",mode:"rail-continue",position:ride("y","z",140)},
 {at:130,kind:"cap"}]};
 const [a,b]=inningMetrics(inn,130);
 eq([a.duration,a.waiting,a["on-train"],a.targetRideSeconds,a.boardings,a.targetBoardings,a.railLegStarts,a.railCompletions,a.unfinishedActions],[30,10,20,20,1,1,2,1,1],"continuation + clipping");
 eq([b.walking,b.walkStarts,b.walkCompletions,b.unfinishedActions],[30,1,0,1],"truncated walk");
 const edge={inning:"i2",start:0,runner:"A",hunters:["B"],events:[{at:0,team:"A",kind:"missed-transfer",position:{mode:"transfer",stationId:"x",readyAt:1}},{at:1,team:"A",kind:"complete",mode:"transfer",position:station("x",1)},{at:1,kind:"cap"}]};
 const [c,d]=inningMetrics(edge,1);eq([c.transfer,c.missedTransfers,d.station],[1,1,1],"transfer + idle");
 let rejected=false;try{inningMetrics({...inn,events:inn.events.filter(e=>e.at!==120)},130);}catch{rejected=true;}eq(rejected,true,"missing completion");
 const rows=[];for(const layout of ["standard","near-hankyu"])for(const teamCount of [2,3])for(const [i,seed] of [0,42,1024,65535,20261210].entries()){
  const boardInn={inning:"i1",start:0,runner:"A",hunters:teamCount===2?["B"]:["B","C"],events:[{at:10,kind:"cap"}]};
  const result={kind:"normal",timeline:[{kind:"start",inning:"i1",at:0},{kind:"stop",inning:"i1",at:10}],boardInnings:[boardInn],...(teamCount===2?{winner:"tie"}:{rankGroups:[["A","B","C"]]})};
  rows.push({layout,scenario:{teamCount,seed,encounter:["verified","denied","unknown","verified","denied"][i]},sides:[0,2,4,6].map(extra=>({extra,status:"completed",result}))});
 }
 rows[0].sides[1]={extra:2,status:"pending",result:{...rows[0].sides[0].result,kind:"review-required",winner:null}};
 const data={status:"unadopted synthetic pilot",head:"a".repeat(40),policies:{runner:"P01",hunter:"P03"},seeds:[0,42,1024,65535,20261210],encounters:["verified","denied","unknown","verified","denied"],rows};
 const out=analyze(data),g=out.groups[0].conditions[1];
 eq([out.sourceMatches,g.pairedNormalMatches,g.excludedPairs,g.statusChanges,g.counts.pending,g.meanPairedDeltaByRole[0].mean.waiting],[80,4,1,1,1,0],"paired exclusion");
 return {tests:5,passed:5};
}

const args=process.argv.slice(2);
if(args.length!==1)throw Error('usage: node movement-metrics.mjs <pilot.json|--self-test>');
if(args[0]==='--self-test')console.log(JSON.stringify(selfTest()));
else {const bytes=readFileSync(args[0]);console.log(JSON.stringify({...analyze(JSON.parse(bytes)),sourceSha256:createHash('sha256').update(bytes).digest('hex')},null,2));}
