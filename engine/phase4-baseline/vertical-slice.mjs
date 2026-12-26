import { policyInput, nextBoundary, syntheticReport } from './contract.mjs';
import {createRailTransitions} from './rail-transitions.mjs';
import {chooseP04Sub,fixedSubSystem} from './p04-sub-policy.mjs';
import {chooseP04} from './p04-policy.mjs';
import {createP03} from './p03-policy.mjs';
import {createP02} from './p02-policy.mjs';
import {initialSub,subStep} from './sub-admission.mjs';
import {initialLinkedSub,linkedSubTick,linkedWaitStation,linkedCommittedWait} from './linked-sub-loop.mjs';
import {regionOf,regionFrame,visitEvidence,confirmRegionSlot,confirmedFrame} from './region-evidence.mjs';
import {researchProposal,researchHunterChoice,researchRunnerChoice,createResearchInning,researchAvoidanceChoice} from './research-loop.mjs';
import { projectMainNotice } from './main-notice.mjs';
import { createRoutingEngine } from '../routing/earliest-arrival.mjs';
import { comparePairs } from '../adjudication/adjudicate.mjs';
import { replayPrepared } from '../../experiments/phase4-baseline/stop-input/bridge.mjs';

// Fixed research fixture, not an actual timetable or new game rule.
const T = 12, W = 2, V = 1;
const teams = ['A','B'];
const stations = ['a','b','c','d'];
const buffers = {initial:0,walk:1,samePlatform:1,differentPlatform:1};
const trip = (from,to,t) => ({tripId:`${from}-${to}-${t}`,serviceId:`${from}-${to}`,stops:[
  {stationId:from,platformId:'p',arrival:t,departure:t,canBoard:true,canAlight:false},
  {stationId:to,platformId:'p',arrival:t+2,departure:t+2,canBoard:false,canAlight:true}
]});
const trips = [0,4,8].flatMap(t=>[trip('a','d',t),trip('d','b',t),trip('b','c',t),trip('c','a',t)]);
const walks = [['a','b'],['b','c'],['c','d'],['d','a']].flatMap(([a,b])=>
  [[a,b],[b,a]].map(([from,to])=>({linkId:`${from}-${to}`,fromStationId:from,toStationId:to,duration:2})));
const throughTrips=[0,4,8].map(t=>({tripId:'through-'+t,serviceId:'through',stops:[
  {stationId:'a',platformId:'p',arrival:t,departure:t,canBoard:true,canAlight:false},
  {stationId:'b',platformId:'p',arrival:t+1,departure:t+2,canBoard:false,canAlight:false},
  {stationId:'c',platformId:'p',arrival:t+3,departure:t+3,canBoard:false,canAlight:true}
]}));
function railFixture(extended){
  const table={horizon:T,stations,trips:extended?[...trips,...throughTrips]:trips,walks,buffers};
  return {table,routing:createRoutingEngine(table),rail:createRailTransitions(table),
    p02:createP02(table,{west:['a','b'],east:['c','d']}),
    p03:createP03(table,{west:['a','b'],east:['c','d']})};
}
const simpleRail=railFixture(false),extendedRail=railFixture(true);
const isTick = x=>Number.isSafeInteger(x)&&x>=0;
const atStation = p=>['station','waiting','transfer'].includes(p.mode)?p.stationId:null;
const fresh = (stationId,start)=>({position:{mode:'station',stationId,readyAt:start},context:{kind:'initial',arrivedAt:start},walkStreak:0,walkTotal:0});

// Independent stream per team. P01 accepts only the policy projection.
export function p01(input, rng) {
  if (!Number.isInteger(rng)||rng<0||rng>0xffffffff||!input.actionHints.length) throw new TypeError('policy state');
  const next = (Math.imul(1664525,rng)+1013904223)>>>0;
  return {rng:next,actionId:input.actionHints[Math.floor(next/4294967296*input.actionHints.length)].actionId};
}

function available(state,at,fixture) {
  if (state.position.mode !== 'station'||state.position.readyAt>at) throw new Error('not ready');
  const from=state.position.stationId;
  const options=new Map([['wait',{hint:{actionId:'wait',kind:'wait',destination:null}}]]);
  for(const destination of stations) {
    if(destination===from)continue;
    const route=fixture.routing.earliestArrival({start:{mode:'off',stationId:from,context:state.context,
      walkStreak:state.walkStreak,walkTotal:state.walkTotal},destination,startTime:at,deadline:T});
    if(!route)continue;
    const [a,b]=route.actions;
    // Only immediate one-leg paths may be applied in this slice. Other
    // itineraries remain internal candidates, never committed movements.
    const directWalk=route.actions.length===1&&a.kind==='walk'&&a.start===at;
    const last=route.actions.at(-1);
    const directTrain=a.kind==='board'&&a.departure===at&&last.kind==='alight'&&
      route.actions.slice(1,-1).every(x=>x.kind==='continue'&&x.tripId===a.tripId)&&last.tripId===a.tripId;
    if(!directWalk&&!directTrain)continue;
    const actionId='route:'+destination;
    options.set(actionId,{hint:{actionId,kind:'route-query',destination},leg:a,railPlan:directTrain?route.actions.slice(1):null});
  }
  return options;
}

// All action IDs, including invalid fixture requests, enter this boundary.
function submit(state,at,options,actionId,fixture,miss=false) {
  if(typeof actionId!=='string'||!options.has(actionId))return false;
  return apply(state,at,options.get(actionId),fixture,miss);
}
function waitUntil(from,at,fixture){
  const next=fixture.table.trips.flatMap(t=>t.stops.filter(s=>s.stationId===from&&s.canBoard&&s.departure>at).map(s=>s.departure));
  return Math.min(T,at+2,...next);
}
function estimates(state,at,options,fixture){
  const from=state.position.stationId;
  return [...options.values()].map(option=>{
    const readyAt=option.readyAt??(!option.leg?waitUntil(from,at,fixture):
      option.leg.kind==='walk'?option.leg.end:Math.min(T,option.railPlan.at(-1).end+1));
    return {actionId:option.hint.actionId,stationId:option.hint.destination??from,readyAt};
  });
}
function apply(state,at,option,fixture,miss) {
  if(!option)return false;
  const from=state.position.stationId;
  if(!option.leg) {
    // Fixed positive wait quantum, shortened to an upcoming departure/cap.
    state.position={mode:'waiting',stationId:from,until:option.readyAt??waitUntil(from,at,fixture)};
    return true;
  }
  const a=option.leg;
  if(a.kind==='walk'){
    const w=fixture.table.walks.find(x=>x.linkId===a.linkId&&x.fromStationId===from&&x.toStationId===a.to&&at+x.duration===a.end);
    if(!w)return false;
    state.position={mode:'walking',linkId:w.linkId,fromStationId:from,toStationId:w.toStationId,arrivalAt:a.end};
  }else{
    const step=fixture.rail.board({stationId:from,at,readyAt:miss?at+1:state.position.readyAt,action:a});
    if(step.kind==='missed-transfer'){
      state.position={mode:'transfer',stationId:from,readyAt:step.position.readyAt};
      return 'missed-transfer';
    }
    if(step.kind!=='committed')return false;
    state.position=step.position;state.railPlan=option.railPlan.slice();
    state.walkStreak=0;
  }
  return true;
}
function complete(state,at,fixture) {
  const p=state.position;
  if(nextBoundary(p,at).at!==at||p.mode==='station')return null;
  if(p.mode==='walking'){
    const w=fixture.table.walks.find(x=>x.linkId===p.linkId);
    state.walkStreak++;state.walkTotal+=w.duration;
    state.context={kind:'walk',arrivedAt:at};
    state.position={mode:'station',stationId:p.toStationId,readyAt:at};
  }else if(p.mode==='on-train'){
    const step=fixture.rail.arrive({position:p,at,action:state.railPlan?.[0]});
    if(step.kind==='committed'){state.position=step.position;state.railPlan.shift();return 'rail-continue';}
    if(step.kind!=='alighted')throw Error('invalid committed rail plan');
    state.context=step.context;
    state.position=fixture.actions?step.position:{mode:'transfer',stationId:p.toStationId,readyAt:at+1};
    delete state.railPlan;
  }else{
    state.position={mode:'station',stationId:p.stationId,readyAt:at};
  }
  return p.mode;
}

// The second argument is supplied by the board runner with validated
// absolute times and a timetable shared by every inning.
export function runInning({seed,runner,inning,encounter='verified',safetyAt=null,delay=1,hunterStart='b',invalidProbeTeam=null,noticeRecords=[],teamCount=2,secondHunterStart='d',regionOptions=null,visitMission=false,visitVerified=true,subScript=null,subWait=6,extendedRailFixture=false,policyByRole=null,missedTransferTeam=null,autoSub=false,autoSubVerified=true},board=null) {
  if(!Number.isInteger(seed)||seed<0||seed>0xffffffff||![2,3].includes(teamCount)||!['A','B',...(teamCount===3?['C']:[])].includes(runner)||!['verified','denied','unknown'].includes(encounter)||
      ![0,1,2].includes(delay)||!stations.includes(hunterStart)||!stations.includes(secondHunterStart)||
      (invalidProbeTeam!==null&&!['A','B',...(teamCount===3?['C']:[])].includes(invalidProbeTeam))||!Array.isArray(noticeRecords)||(safetyAt!==null&&(!isTick(safetyAt)||safetyAt>(board?.T??T))))throw new TypeError('fixture');
  if(regionOptions!==null&&(![0,1,2].includes(regionOptions.delay)||!isTick(regionOptions.maxAge)||typeof regionOptions.verified!=='boolean'))throw new TypeError('region options');
  if(typeof visitMission!=='boolean'||typeof visitVerified!=='boolean'||(visitMission&&noticeRecords.length))throw new TypeError('visit fixture');
  if(subScript!==null&&(!Array.isArray(subScript)||!Array.from(subScript).every(c=>c&&isTick(c.at)&&c.at<T)||new Set(subScript.map(c=>c.at)).size!==subScript.length||!isTick(subWait)))throw new TypeError('sub script');
  if(typeof extendedRailFixture!=='boolean'||(policyByRole!==null&&(!policyByRole||
    !['P01','P02','P04'].includes(policyByRole.runner)||!['P01','P02','P03'].includes(policyByRole.hunter)))||
    (missedTransferTeam!==null&&!['A','B',...(teamCount===3?['C']:[])].includes(missedTransferTeam)))throw new TypeError('rail/policy fixture');
  if(typeof autoSub!=='boolean'||typeof autoSubVerified!=='boolean'||
    (autoSub&&(subScript!==null||policyByRole?.runner!=='P04'||!isTick(subWait))))throw new TypeError('auto sub fixture');
  const fixture=board?.fixture??(extendedRailFixture?extendedRail:simpleRail);
  const start=board?.start??0,duration=board?.T??T,cap=start+duration;
  const mainMission=board?.mainMission;
  const sampleAt=mainMission?start+mainMission.sampleOffset:visitMission?2:null;
  let objective=mainMission?{kind:'fixed-station-visit',stationId:mainMission.stationId,sampleAt}:
    visitMission?{kind:'fixed-west-visit',sampleAt:2,verified:true}:null;
  const safetyTick=safetyAt===null?null:start+safetyAt;
  const reportDelay=board?.captureDelay??delay;
  const matchId=board?.matchId??'fixture';
  let missed=false;
  let sub=subScript===null&&!autoSub?null:initialSub({inning,runner,waitSeconds:subWait});
  const subTrace=[];
  const activeTeams=teamCount===3?['A','B','C']:teams;
  const hunters=activeTeams.filter(t=>t!==runner),hunter=hunters[0];
  const scope={matchId,inningId:inning,teamIds:activeTeams,systemIds:['S']};
  const states={[runner]:fresh(board?.starts.runner??'a',start),[hunter]:fresh(board?.starts.hunters[0]??hunterStart,start)};
  if(teamCount===3)states[hunters[1]]=fresh(board?.starts.hunters[1]??secondHunterStart,start);
  const rng={A:(seed^0x9e3779b9)>>>0,B:(seed^0x85ebca6b)>>>0};
  if(teamCount===3)rng.C=(seed^0xc2b2ae35)>>>0;
  if(board?.researchRngOrder!==undefined){
    if(!board?.research?.eventMode||!(teamCount===3?['ABC','BCA','CAB']:['AB','BA']).includes(board.researchRngOrder))throw new TypeError('research RNG order');
    const original={...rng};
    for(const [i,t] of activeTeams.entries())rng[t]=original[board.researchRngOrder[i]];
  }
  const events=[],records=[],published=[],decisionTrace=[],rejected=[],notices=[],regionSamples=[],regionNotices=[],generatedMissionRows=[],generatedNotices=[];
  const notification={inning,hunters,s:0,T,hard:T+W+V+2,
    main:{id:'m1',kind:'example',condition:visitMission?'west at tick 2':'synthetic',deadline:4},approvedAttributes:['station-zone']};
  const research=createResearchInning(board?.research??null,start,hunters);
  let researchPlan=null,researchProposalTrace=null,researchNextSeed=null;
  const multiSlots=research?.multiSlotOffsets??null;
  let linked=research?.linkedSubMode?initialLinkedSub({inning,runner,seed}):null;
  const researchPlans=[],researchProposalTraces=[],researchNotifications=[];
  const researchActions=[],hunterSamples=[],hunterNotices=[],runnerAvoidanceActions=[];
  const hunterPublication=['synthetic-regions-v1','synthetic-event-regions-v1'].includes(research?.hunterPublicMode);
  const boardNoticeSlots=(research?(multiSlots?multiSlots.map(offset=>offset+research.config.noticeOffset-research.config.issueOffset):[research.config.noticeOffset]):board?.mainNoticeOffsets??[]).map(offset=>start+offset);
  let boardNotification=!research&&boardNoticeSlots.length?{inning,hunters,s:start,T:duration,hard:cap,
    main:{id:'m1',kind:'fixed-station-visit',condition:`station ${mainMission.stationId} at ${sampleAt}`,deadline:start+mainMission.deadlineOffset},approvedAttributes:[]}:null;
  const regionConfig=board?.regionConfig??null;
  const slots=board?(regionConfig?.publicationOffsets??[]).map(offset=>start+offset):[4,8];
  // Private research output only. Never pass these snapshots back to policies.
  const audit=board?.h4Audit?{inning,runner,start,cap,safetyTick,decisions:[]}:null;
  if(audit&&board.regionContinuity)audit.regionProofs=[];
  let at=start,priorContacts=new Map(),localSafety=null;
  while(true){
    // Safety and cap prevent new decisions at their boundary.
    if(safetyTick===at){localSafety=at;events.push({at,kind:'safety'});break;}
    if(at===cap){events.push({at,kind:'cap'});break;}
    for(const t of activeTeams){
      const mode=complete(states[t],at,fixture);
      if(mode)events.push({at,team:t,kind:'complete',mode,...(board?{position:{...states[t].position}}:{})});
    }
    if(records.some(r=>r.receivedAt===at&&r.payload.classification==='eligible')){
      events.push({at,kind:'capture-receipt'});break;
    }
    // Published locations remain empty in this fixture. Notice records
    // are explicit synthetic evidence, not generated mission results.
    const a=atStation(states[runner].position);
    for(const h of hunters){
      const b=atStation(states[h].position);
      const contact=a!==null&&a===b&&(!board||
        (fixture.actions.competitionEligible(states[runner].position)&&board.facilities.has(a)))?a:null;
      if(contact!==null&&contact!==priorContacts.get(h)){
        const witness={stationId:contact,hunter:h,runner,at,facility:'permitted',encounter,
          location:'same',error:'bounded',communication:'available',verified:true};
        const report=syntheticReport({witness,hunter:h,runner,at,delay:reportDelay,seq:records.length+1,matchId,inningId:inning,reportId:'c'+(records.length+1)});
        if(report){records.push(report);events.push({at,kind:'synthetic-report',receipt:report.receivedAt,classification:report.payload.classification});}
      }
      priorContacts.set(h,contact);
    }
    const receipts=records.filter(r=>r.receivedAt===at);
    if(receipts.some(r=>r.payload.classification==='eligible')){events.push({at,kind:'capture-receipt'});break;}
    if(sub){
      const own=states[runner].position;
      // Only the fixed station-presence evidence classifier sees verification.
      const command=autoSub?(fixedSubSystem({at,runner,position:own,slot:sub.slot,verified:autoSubVerified})??
        chooseP04Sub({at,cap:T,runner,position:own,slot:sub.slot?{...sub.slot}:null,
          waitUntil:Math.max(0,...sub.offers.filter(o=>!o.waived).map(o=>o.until)),mainSampleAt:visitMission?2:0})):
        subScript.find(c=>c.at===at)??null;
      const checked=subStep(sub,{at,command,position:states[runner].position,feasible:true,
        blocked:records.some(r=>r.occurredAt<=at&&(r.payload.classification==='hold'||(r.receivedAt>at&&r.payload.classification==='eligible'))),cap:T});
      sub=checked.state;
      if(command)subTrace.push({at,kind:command.kind,generation:command.generation,accepted:checked.accepted,reason:checked.reason});
    }
    if(at===sampleAt){
      // Evidence sees actual station presence, with ticks relative to the inning.
      const evidence=visitEvidence({position:states[runner].position,runner,inning,at:at-start,
        sampleAt:sampleAt-start,stationId:mainMission?.stationId,verified:board?.visitVerified??visitVerified});
      if(evidence){
        generatedMissionRows.push(evidence);
        if(!board||boardNotification)generatedNotices.push({inning,verified:true,kind:'result',target:'m1',receipt:at,status:'achieved',responsibility:'undetermined',attributes:[]});
      }
    }
    const activeRegion=regionConfig??regionOptions;
    const regionDelay=regionConfig?.observationDelaySeconds??regionOptions?.delay;
    const regionMaxAge=regionConfig?.maxAgeSeconds??regionOptions?.maxAge;
    if(activeRegion&&slots.some(slot=>slot-regionDelay===at)){
      const offset=at-start+regionDelay;
      const missing=regionConfig?.missingOffsets?.includes(offset)??false;
      const unverified=regionConfig?.unverifiedOffsets?.includes(offset)??false;
      regionSamples.push({inning,team:runner,observedAt:at,receivedAt:at+regionDelay,
        region:missing?null:regionOf(states[runner].position,regionConfig?.regions),
        verified:regionConfig?!unverified:regionOptions.verified});
      if(hunterPublication)for(const h of hunters)hunterSamples.push({inning,team:h,observedAt:at,receivedAt:at+regionDelay,
        region:missing?null:regionOf(states[h].position,regionConfig.regions),verified:!unverified});
    }
    if(slots.includes(at)){
      if(hunterPublication&&!records.some(r=>r.occurredAt<=at&&(r.payload.classification==='hold'||r.receivedAt>at&&r.payload.classification==='eligible')))
        for(const h of hunters)hunterNotices.push({inningId:inning,recipientTeamId:runner,frame:regionFrame({runner:h,inning,slot:at,samples:hunterSamples,maxAge:regionMaxAge,regionStations:regionConfig.regions})});
      if(activeRegion){
        const frame=regionFrame({runner,inning,slot:at,samples:regionSamples,maxAge:regionMaxAge,
          ...(regionConfig?{regionStations:regionConfig.regions}:{})});
        if(board?.regionContinuity){
          const target={match:matchId,inning,runner,slot:at};
          const proof=confirmRegionSlot(target,records);
          audit?.regionProofs.push(proof);
          regionNotices.push(confirmedFrame(target,frame,proof));
        }else regionNotices.push(frame);
      }
      if(!board&&visitMission&&!records.some(r=>r.occurredAt<=at&&r.receivedAt>at&&r.payload.classification!=='invalid'))
        generatedNotices.push({inning,verified:true,kind:'continuity',through:at,receipt:at});
      if(!board){
        const frame=projectMainNotice(notification,visitMission?generatedNotices:noticeRecords,[],at);
        if(frame)notices.push(frame);
      }
    }
    if(multiSlots&&researchPlan&&at>=start+researchPlan.deadline){
      researchPlan=null;objective=null;
    }
    const slotIndex=multiSlots?multiSlots.indexOf(at-start):0;
    if(research&&(multiSlots?slotIndex>=0:at===start+research.config.issueOffset)){
      // Same continuity gate as result notifications: no issuance while a
      // capture claim is unresolved. Do not expose private claim details.
      const blocked=records.some(r=>r.occurredAt<=at&&(r.payload.classification==='hold'||(r.receivedAt>at&&r.payload.classification==='eligible')));
      const shift=multiSlots?multiSlots[slotIndex]-research.config.issueOffset:0;
      const slotResearch=multiSlots?{...research,config:{...research.config,issueOffset:research.config.issueOffset+shift,
        deadlineOffset:research.config.deadlineOffset+shift,noticeOffset:research.config.noticeOffset+shift}}:research;
      const draw=researchProposal({research:slotResearch,inning,runner,start,at,frames:regionNotices,seed,continuityConfirmed:!blocked,
        ...(multiSlots?{slotIndex,slotSeed:researchNextSeed}:{})});
      if(multiSlots){
        researchNextSeed=draw.nextSeed;
        researchProposalTraces.push({slot:slotIndex,...draw});
      }else researchProposalTrace=draw;
      if(draw.proposal){
        const stationIds=[...draw.proposal.stationIds];
        const stationId=stationIds[0];
        researchPlan={id:multiSlots?'m'+(slotIndex+1):'m1',start:slotResearch.config.issueOffset,deadline:slotResearch.config.deadlineOffset};
        if(multiSlots)researchPlans.push(researchPlan);
        objective=stationIds.length===1?{kind:'fixed-station-visit',stationId,sampleAt:start+researchPlan.deadline-1}:
          {kind:'research-station-choice',stationIds,sampleAt:start+researchPlan.deadline-1};
        boardNotification={inning,hunters,s:start,T:duration,hard:cap,
          main:{id:researchPlan.id,kind:'research-visit',condition:'visit '+stationIds.join(' or '),deadline:start+researchPlan.deadline},approvedAttributes:[]};
        if(multiSlots)researchNotifications.push({at:start+slotResearch.config.noticeOffset,settings:boardNotification});
      }
    }
    if(researchPlan&&at>start+researchPlan.start&&at<start+researchPlan.deadline&&!generatedMissionRows.some(r=>r.target===researchPlan.id)){
      const present=atStation(states[runner].position);
      const targets=objective.stationIds??[objective.stationId];
      const evidence=targets.includes(present)?visitEvidence({position:states[runner].position,runner,inning,at:at-start,
        sampleAt:at-start,stationId:present,verified:board.visitVerified}):null;
      if(evidence){
        generatedMissionRows.push(multiSlots?{...evidence,target:researchPlan.id,id:'synthetic-main-visit-'+researchPlan.id,seq:generatedMissionRows.length+1}:evidence);
        generatedNotices.push({inning,verified:true,kind:'result',target:researchPlan.id,receipt:at,status:'achieved',responsibility:'undetermined',attributes:[]});
      }
    }
    if(linked){
      const own=states[runner],blocked=records.some(r=>r.occurredAt<=at&&(r.payload.classification==='hold'||(r.receivedAt>at&&r.payload.classification==='eligible')));
      const parent=researchPlan&&!generatedMissionRows.some(r=>r.target===researchPlan.id)?researchPlan:null;
      // A stationary, decision-ready competition station has a legal wait.
      const canWait=fixture.actions.competitionEligible(own.position)&&
        ((own.position.mode==='station'&&own.position.readyAt<=at&&
          fixture.actions.candidates({position:own.position,context:own.context,at,start,cap,waitSeconds:board.waitSeconds}).some(o=>o.hint.actionId==='wait'))||
          (research.linkedSub59Mode===true&&linkedCommittedWait(own.position,at)));
      linked=linkedSubTick(linked,{at:at-start,cap:duration,parent,blocked,position:own.position,canWait,verified:board.visitVerified});
    }
    if((multiSlots?researchNotifications.some(n=>n.at===at):boardNotification)&&boardNoticeSlots.includes(at)){
      // No result from missing visit evidence, and no continuation claim
      // while capture evidence remains unresolved. Never infer failure.
      const blocked=records.some(r=>r.occurredAt<=at&&(r.payload.classification==='hold'||(r.receivedAt>at&&r.payload.classification==='eligible')));
      if(!blocked){
        generatedNotices.push({inning,verified:true,kind:'continuity',through:at,receipt:at});
        const targets=multiSlots?researchNotifications.filter(n=>n.at===at).map(n=>n.settings):[boardNotification];
        for(const target of targets){
          const frame=projectMainNotice(target,generatedNotices,[],at);
          if(frame)notices.push(frame);
        }
      }
    }
    for(const t of activeTeams){
      const s=states[t];
      if(s.position.mode!=='station'||s.position.readyAt>at)continue;
      const options=board?new Map(fixture.actions.candidates({
        position:s.position,context:s.context,at,start,cap,waitSeconds:board.waitSeconds
      }).map(({hint,readyAt,plan:[leg,...railPlan]})=>[hint.actionId,{hint,readyAt,leg,railPlan}])):available(s,at,fixture);
      const input=policyInput({teamId:t,at,role:t===runner?'runner':'hunter',ownPosition:s.position,
        publishedLocations:published,actionHints:[...options.values()].map(o=>o.hint),
        mainNotices:notices.filter(n=>n.recipients.includes(t)).map(({recipients,...notice})=>notice),
        regionNotices:t===runner?[]:regionNotices.slice(-1)},regionConfig?Object.keys(regionConfig.regions):['west','east']);
      if(t===invalidProbeTeam&&!rejected.length){
        const before=structuredClone({states,rng,records,published,notices,regionSamples,regionNotices,generatedMissionRows,generatedNotices,sub,subTrace});
        const accepted=submit(s,at,options,'invalid-fixture-action',fixture);
        const after=structuredClone({states,rng,records,published,notices,regionSamples,regionNotices,generatedMissionRows,generatedNotices,sub,subTrace});
        if(accepted)throw new Error('invalid request accepted');
        rejected.push({at,team:t,accepted,before,after});
      }
      // Internal diagnostic only; never an input to either team.
      if(!board)decisionTrace.push({team:t,at,input:structuredClone(input),rng:rng[t]});
      const snapshot=audit?structuredClone({at,team:t,input,rngBefore:rng[t],
        legalIds:[...options.keys()],context:s.context,
        regionPrefix:t===runner?0:regionNotices.length,
        hunterPrefix:t===runner?hunterNotices.length:0,
        objective:t===runner?objective:null}):null;
      const policy=policyByRole?.[input.role]??'P01';
      let choice=policy==='P04'?chooseP04({input,estimates:estimates(s,at,options,fixture),rng:rng[t],fallback:fixture.p02,
        objective}):
        policy==='P03'?fixture.p03.choose(input,estimates(s,at,options,fixture),rng[t]):
        policy==='P02'?fixture.p02.choose(input,estimates(s,at,options,fixture),rng[t]):p01(input,rng[t]);
      if(research&&input.role==='hunter'&&research.config.hunterMode==='belief'){
        const beliefAudit=snapshot&&research.eventMode?{choices:[],forecasts:[]}:null;
        if(beliefAudit)snapshot.beliefAudit=beliefAudit;
        const chosen=researchHunterChoice({research,beliefAudit,inning,runner,start,at,frames:regionNotices,teamId:t,
          ownStation:s.position.stationId,context:s.context,seed:rng[t],baseline:choice,legalIds:[...options.keys()]});
        choice=chosen;
        researchActions.push({at,team:t,actionId:chosen.actionId,rng:chosen.rng,reason:chosen.reason,...(research.predictionAuditMode?{predictionAudit:chosen.predictionAudit}:{})});
      }
      const missionActive=!!(researchPlan&&objective&&at<objective.sampleAt&&!generatedMissionRows.some(r=>r.target===researchPlan.id));
      if(['lookahead','avoidance','public-greedy','public-control'].includes(research?.runnerMode)&&input.role==='runner'&&missionActive){
        choice=researchRunnerChoice({research,start,at,ownStation:s.position.stationId,context:s.context,objective,baseline:choice,legalIds:[...options.keys()]});
      }
      if(hunterPublication&&input.role==='runner'){
        choice=researchAvoidanceChoice({research,inning,runner,hunterIds:hunters,start,at,ownStation:s.position.stationId,context:s.context,notices:hunterNotices,baseline:choice,legalIds:[...options.keys()],missionActive,
          recordHistory:snapshot?history=>{ snapshot.runnerHistory=history; }:undefined});
        runnerAvoidanceActions.push({at,team:t,actionId:choice.actionId,rng:choice.rng,reason:choice.reason,allowedIds:choice.allowedIds,missionActive,...(research.eventMode?{diagnostics:choice.diagnostics??null}:{})});
      }
      // Private runner objective only. Do not add it to policyInput or hunter notices.
      if(linked&&t===runner&&linkedWaitStation(linked)===s.position.stationId&&options.has('wait'))choice={...choice,actionId:'wait'};
      if(audit)audit.decisions.push({...snapshot,actionId:choice.actionId,rngAfter:choice.rng,
        allowedIds:[...(t===runner&&hunterPublication?choice.allowedIds:options.keys())]});
      rng[t]=choice.rng;
      const probe=!missed&&t===missedTransferTeam&&options.get(choice.actionId)?.leg?.kind==='board';
      const accepted=submit(s,at,options,choice.actionId,fixture,probe);
      if(accepted==='missed-transfer'){missed=true;events.push({at,kind:'missed-transfer',team:t,position:{...s.position}});continue;}
      if(!accepted)throw new Error('legal hint failed');
      events.push({at,kind:'action',team:t,actionId:choice.actionId,position:{...s.position}});
    }
    const nexts=activeTeams.map(t=>nextBoundary(states[t].position,at).at);
    nexts.push(cap,...boardNoticeSlots.filter(slot=>slot>at),...slots.filter(slot=>slot>at),...records.filter(r=>r.receivedAt>at).map(r=>r.receivedAt));
    if(activeRegion)nexts.push(...slots.map(slot=>slot-regionDelay).filter(t=>t>at));
    if(sampleAt!==null&&at<sampleAt)nexts.push(sampleAt);
    if(multiSlots){
      nexts.push(...multiSlots.map(offset=>start+offset).filter(t=>t>at));
      if(researchPlan&&at<start+researchPlan.deadline)nexts.push(at+1);
    }else if(research){const issue=start+research.config.issueOffset,deadline=start+research.config.deadlineOffset;
      if(at<issue)nexts.push(issue);else if(researchPlan&&at<deadline)nexts.push(at+1);
    }
    if(linked)nexts.push(at+1);
    if(sub){if(autoSub)nexts.push(at+1);else nexts.push(...subScript.filter(c=>c.at>at).map(c=>c.at));if(sub.slot&&sub.slot.deadline>at)nexts.push(sub.slot.deadline);}
    if(safetyTick!==null&&safetyTick>at)nexts.push(safetyTick);
    const next=Math.min(...nexts);
    if(next<=at)throw new Error('nonadvancing clock');
    at=next;
  }
  // The match clock shifts relative mission rows and owns settlement.
  if(audit)board.h4Audit.push({...audit,...structuredClone({
    terminalEvent:events.at(-1),records,generatedMissionRows,generatedNotices,
    mainNotices:notices,regionNotices,hunterNotices
  })});
  if(board)return {events,records,notices,...(regionConfig?{regionNotices}:{}),...(mainMission?{
    mainPlan:[{id:'m1',start:0,deadline:mainMission.deadlineOffset}],generatedMissionRows
  }:{}),...(research?{mainPlan:multiSlots?researchPlans:researchPlan?[researchPlan]:[],generatedMissionRows,researchProposalTrace,researchActions,...(multiSlots?{researchProposalTraces}:{}),...(linked?{subRows:linked.state.rows,linkedSubPrivateOffers:linked.privateOffers}:{})}:{}) ,...(hunterPublication?{hunterNotices,runnerAvoidanceActions}:{})};
  // Wait through the synthetic closure window. Reports outside the bridge
  // boundary are held, not silently removed; no automatic correction.
  const config={inning,runner,hunters,systemActors:['S'],s:0,T,W,V,
    hard:T+W+V+2,now:T+W+V,closedThrough:T+W,mainPlan:[]};
  const result=replayPrepared(scope,config,records,localSafety);
  const d=result.adjudication;
  const outcome=d?.kind==='normal'?{kind:'normal',reason:d.reason,L:d.L,T:d.T,score:d.score}:
    {kind:d?.kind??result.kind,reason:d?.cause??result.reason??'unresolved',score:null};
  return {inning,runner,hunter,...(teamCount===3?{hunters}:{}),pairId:'pair-1',...outcome,events,records,notices,decisionTrace,rejected,...(regionOptions?{regionNotices}:{}),...(visitMission?{generatedMissionRows}: {}),...(sub?{subRows:sub.rows,subTrace}: {})};
}
export function runMatch(config){
  if(config.teamCount!==undefined&&config.teamCount!==2)throw new TypeError('use three-team cycle');
  const innings=teams.map((runner,i)=>runInning({...config,runner,inning:'i'+(i+1)}));
  // Relative fixture clock is reset for each mirrored inning. This is not
  // yet a global match clock or production preparation/settlement ledger.
  return {innings,winner:comparePairs(innings,teams)};
}
