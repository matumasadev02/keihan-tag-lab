// Additional replay checks for the four fixed profiles only. No real
// evidence or transport guarantees follow from this synthetic clock.
import assert from 'node:assert/strict';
import {timetable} from './h4-movement-replay.mjs';
import {checkMissions} from './h4-mission-check.mjs';
import {planGroups,settingsForCondition} from './phase5-b-pilot.mjs';

const masks={A:0x9e3779b9,B:0x85ebca6b,C:0xc2b2ae35};
const advance=x=>(Math.imul(x,1664525)+1013904223)>>>0;

// Build occupancy BEFORE the action at each tick. Only a wait preserves
// presence between decisions. Passing a station by train is not a visit.
function reconstruct(t,b,settings,g,moves,counts){
  const teams=[...'ABC'].slice(0,g.teamCount);
  const hunters=teams.filter(id=>id!==t.runner);
  const starts=[...settings.starts.hunters];
  if(g.teamCount===3&&t.runner==='B')starts.reverse();
  const presence=new Map(),readyTimes=new Map();
  const trips=new Map(settings.board.input.trips.map(x=>[x.tripId,x.stops]));
  const events=[];
  for(const [index,team] of teams.entries()){
    let station=team===t.runner?settings.starts.runner:starts[hunters.indexOf(team)];
    let rng=(g.seed^masks[g.controls.rngOrder[index]])>>>0;
    const atTick=new Map([[t.start,station]]);
    presence.set(team,atTick);
    for(const d of t.decisions.filter(d=>d.team===team)){
      assert.equal(d.rngBefore,rng,'assigned random stream');
      rng=advance(rng);
      assert.equal(d.rngAfter,rng,'one movement draw');
      const {at,actionId,context}=d;
      assert.equal(atTick.get(at),station);
      const options=moves({station,at,context},t.cap);
      const next=options.get(actionId);
      readyTimes.set(d,d.legalIds.map(id=>options.get(id).at).filter(v=>v<t.cap));
      let position;
      if(actionId==='wait'){
        position={mode:'waiting',stationId:station,until:next.at};
        for(let tick=at+1;tick<next.at;tick++)atTick.set(tick,station);
      }else{
        const [kind,id,from,to]=JSON.parse(actionId);
        if(kind==='walk'){
          position={mode:'walking',linkId:id,fromStationId:station,toStationId:next.station,arrivalAt:next.at};
        }else{
          const stops=trips.get(id);
          const leg=j=>({mode:'on-train',tripId:id,fromStationId:stops[j].stationId,
            toStationId:stops[j+1].stationId,arrivalAt:stops[j+1].arrival});
          position=leg(from);
          for(let j=from+1;j<to;j++)events.push({at:stops[j].arrival,team,kind:'complete',
            mode:'rail-continue',position:leg(j)});
        }
      }
      events.push({at,kind:'action',team,actionId,position});
      station=next.station;
      atTick.set(next.at,station);
      events.push({at:next.at,team,kind:'complete',mode:position.mode,
        position:{mode:'station',stationId:station,readyAt:next.at}});
      counts.movements++;
    }
  }
  let terminal=t.cap,captures=[];
  const runner=presence.get(t.runner);
  for(let at=t.start;at<t.cap;at++){
    const station=runner.get(at);
    if(!settings.facilities.includes(station)||!settings.board.competitionStations.includes(station))continue;
    captures=hunters.filter(h=>presence.get(h).get(at)===station);
    if(captures.length){terminal=at;break;}
  }
  const stop=Math.min(t.cap,terminal+1);
  const records=captures.map((ownerId,j)=>({
    contractVersion:'phase4-input-v1',type:'event',id:'c'+(j+1),matchId:'board-p04',
    inningId:t.inning,ownerId,kind:'capture-report',occurredAt:terminal,receivedAt:terminal+1,
    receiptSequence:j+1,payload:{classification:'eligible',stationId:runner.get(terminal)}
  }));
  assert.deepEqual(b.records,records,'synthetic contact');
  for(const r of records)events.push({at:terminal,kind:'synthetic-report',receipt:r.receivedAt,classification:'eligible'});
  const order={complete:0,'synthetic-report':1,action:2};
  const expected=events.filter(e=>e.at<stop||(e.at===stop&&stop<t.cap&&e.kind==='complete'))
    .sort((a,b)=>a.at-b.at||order[a.kind]-order[b.kind]||teams.indexOf(a.team)-teams.indexOf(b.team));
  expected.push({at:stop,kind:stop===t.cap?'cap':'capture-receipt'});
  assert.deepEqual(b.events,expected,'movement and stop sequence');
  return {presence,readyTimes,terminal,captures,stop};
}

function checkChoice(row,d){
  assert(row,'missing policy record');
  assert.deepEqual([row.at,row.team,row.actionId,row.rng],[d.at,d.team,d.actionId,d.rngAfter],
    'policy choice and draw');
}

function checkHistory(t,b,path,settings,counts,predictionAudit,continuity){
  const {regionConfig:cfg,board,researchLoop:r}=settings;
  assert.equal(cfg.observationDelaySeconds,0);
  assert.deepEqual([cfg.missingOffsets,cfg.unverifiedOffsets],[[],[]]);
  const hunters=[...path.presence.keys()].filter(id=>id!==t.runner);
  const frame=(teamId,slot)=>{
    const station=path.presence.get(teamId).get(slot);
    const region=Object.keys(cfg.regions).find(key=>cfg.regions[key].includes(station))??null;
    return {slot,teamId,region,observedAt:region===null?null:slot};
  };
  const slots=cfg.publicationOffsets.map(x=>x+t.start).filter(x=>x<path.stop);
  // Independently derive confirmation from contact, not receipt or saved proof.
  if(continuity){
    const expected=slots.map(slot=>slot>=path.terminal?null:{
      issuer:'synthetic-clock',match:'board-p04',inning:t.inning,runner:t.runner,
      through:slot,receivedAt:slot,continuing:true});
    assert.deepEqual(t.regionProofs,expected,'regional confirmation');
  }else assert(!Object.hasOwn(t,'regionProofs'));
  const runnerFrames=slots.map(slot=>continuity&&slot>=path.terminal?
    {slot,teamId:t.runner,region:null,observedAt:null}:frame(t.runner,slot));
  const hunterFrames=slots.filter(slot=>slot<path.terminal).flatMap(slot=>hunters.map(h=>({
    inningId:t.inning,recipientTeamId:t.runner,frame:frame(h,slot)
  })));
  assert.deepEqual(t.regionNotices,runnerFrames,'runner region provenance');
  assert.deepEqual(t.hunterNotices,hunterFrames,'hunter region provenance');
  counts.regionFrames+=runnerFrames.length+hunterFrames.length;
  const convert=f=>({observedAt:f.slot,publishedAt:f.slot,
    stations:f.region===null?null:[...cfg.regions[f.region]].sort()});
  let runners=0,belief=0;
  for(const d of t.decisions){
    const {at}=d;
    if(d.team===t.runner){
      checkChoice(b.runnerAvoidanceActions[runners++],d);
      assert.deepEqual(d.runnerHistory,hunters.map(id=>({id,initialStations:[...board.input.stations].sort(),
        history:hunterFrames.filter(n=>n.frame.teamId===id&&n.frame.slot<=at).map(n=>convert(n.frame))})),
        'runner history');
      counts.runnerInputs++;
    }else assert(!Object.hasOwn(d,'runnerHistory'));
    if(d.team!==t.runner&&r.hunterMode==='belief'){
      const history=runnerFrames.filter(f=>f.slot<=at).map(convert);
      const times=path.readyTimes.get(d);
      assert.deepEqual(d.beliefAudit,{choices:[{at,history}],
        forecasts:times.length?[{at,history,forecastTimes:[at,...times]}]:[]},'belief history');
      const row=b.researchActions[belief++];
      checkChoice(row,d);
      if(predictionAudit){
        assert.deepEqual(row.predictionAudit,{required:times.length>0,
          budgetExhausted:times.length>0&&row.reason==='budget-exhausted',reason:row.reason},
          'prediction requirement');
        assert.equal(row.reason==='no-forecast',times.length===0);
      }else assert(!Object.hasOwn(row,'predictionAudit'));
      counts.beliefInputs++;
      if(times.length)counts.forecasts++;
    }else assert(!Object.hasOwn(d,'beliefAudit'));
    counts.policyInputs++;
  }
  assert.equal(runners,b.runnerAvoidanceActions.length);
  assert.equal(belief,b.researchActions.length);
}

export function checkBoundaries(id,condition,match,split='development'){
  const group=planGroups(split).find(g=>g.id===id);
  assert(group&&group.conditions.some(c=>c.catalogueMode===condition.catalogueMode&&c.hunterMode===condition.hunterMode));
  const settings=settingsForCondition(group,condition);
  const {board,clock,researchLoop:r}=settings;
  const {scenario,result,h4Trace}=match;
  assert.equal(scenario.safetyAt,null);
  assert.equal(match.manifest.captureDelay,1);
  const proof=checkMissions(id,condition,match,{split});
  assert.equal(proof.fallback,0,'unverified mission subset');
  const moves=timetable(board.input,clock.waitSeconds);
  const counts={movements:0,policyInputs:0,runnerInputs:0,beliefInputs:0,forecasts:0,
    regionFrames:0,stops:0,captures:0,visits:0,noProposal:0};
  assert.equal(result.boardInnings.length,group.teamCount);
  assert.equal(new Set(h4Trace.map(t=>t.runner)).size,group.teamCount);
  const timeline=[];
  let now=group.controls.phaseOffset;
  for(const [j,t] of h4Trace.entries()){
    const b=result.boardInnings[j],i=result.innings[j];
    assert.equal(t.inning,'i'+(j+1));
    assert.equal(t.start,now+clock.h0);
    const {inning,start}=t;
    timeline.push({kind:'prepare',inning,at:now,readyAt:start},{kind:'start',inning,at:start});
    now=t.cap+clock.W+clock.V;
    const path=reconstruct(t,b,settings,group,moves,counts);
    timeline.push({kind:'stop',inning,at:path.stop},{kind:'close',inning,at:t.cap+clock.W},
      {kind:'settlement',inning,at:now,status:'settled'});
    checkHistory(t,b,path,settings,counts,match.manifest.researchLoop.predictionAuditMode,
      scenario.regionContinuity===true);
    assert.deepEqual([i.runner,i.terminal,i.L,i.reason,i.captureTeams],
      [t.runner,path.terminal,path.terminal-t.start,path.captures.length?'capture':'cap',path.captures],
      'capture settlement');
    if(group.teamCount===3){
      assert.deepEqual(i.records,b.records);
      assert.deepEqual(i.notices,b.mainNotices);
    }
    counts.stops++;
    if(path.captures.length)counts.captures++;
    const draw=b.researchProposalTrace;
    const issue=t.start+r.issueOffset,deadline=t.start+r.deadlineOffset;
    if(issue>=path.stop){assert.equal(draw,null);continue;}
    assert.equal(draw.at,r.issueOffset);
    if(!draw.proposal){
      assert.equal(draw.internalStatus,issue>=path.terminal?'continuity-unconfirmed':'no-verified-candidate');
      counts.noProposal++;
      continue;
    }
    assert(issue<path.terminal);
    assert.equal(draw.internalStatus,'proposed');
    assert.equal(draw.proposal.deadline,r.deadlineOffset);
    const targets=draw.proposal.stationIds;
    let visit=null;
    for(let at=issue+1;at<Math.min(deadline,path.terminal);at++){
      if(targets.includes(path.presence.get(t.runner).get(at))){visit=at;break;}
    }
    const achieved=i.main[0].result;
    assert.equal(achieved.status==='achieved'?achieved.t:null,visit,'first eligible visit');
    if(visit!==null)counts.visits++;
    if(split==='reserved'){
      const tie=visit===null&&path.captures.length>0&&issue<path.terminal&&path.terminal<deadline&&
        targets.includes(path.presence.get(t.runner).get(path.terminal));
      assert.deepEqual(t.generatedMissionRows.map(row=>row.tick),
        visit!==null?[visit-t.start]:tie?[path.terminal-t.start]:[],'first recorded visit');
      if(tie)counts.tiedVisits=(counts.tiedVisits??0)+1;
    }
  }
  assert.deepEqual(result.timeline,timeline,'settlement clock');
  assert.equal(result.now,now);
  assert.equal(result.ledger.settlements.length,group.teamCount);
  for(const [j,i] of result.innings.entries()){
    const entry=result.ledger.settlements[j];
    assert.equal(entry.inning,i.inning);
    const {kind,reason,terminal,L,T,score,captureTeams,main,sub}=i;
    assert.deepEqual(entry.payload.result,{kind,reason,terminal,L,T,score,captureTeams,main,sub},'settlement payload');
  }
  assert.equal(counts.movements,proof.checked);
  assert.equal(counts.visits,proof.achieved);
  return {...proof,boundaryChecks:counts};
}
