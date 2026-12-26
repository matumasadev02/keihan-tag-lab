import {createBoardActions} from './board-actions.mjs';
import {createRailTransitions} from './rail-transitions.mjs';
import {runClockedPair} from './clocked-pair.mjs';
import {runThreeCycle} from './three-cycle.mjs';
import {createP02} from './p02-policy.mjs';
import {createP03} from './p03-policy.mjs';
import {validateResearchLoop} from './research-loop.mjs';

/** @typedef {{deadline:number,h0:number,T:number,W:number,V:number,waitSeconds:number}} BoardClock Integer seconds. */
/** @typedef {{runner:string,hunters:string[]}} StartStations Role-based synthetic placement. */
/** @typedef {{regions:Record<string,string[]>,publicationOffsets:number[],observationDelaySeconds:number,maxAgeSeconds:number,missingOffsets?:number[],unverifiedOffsets?:number[]}} BoardRegionConfig Synthetic region evidence settings; offsets are relative to inning start. */
/**
 * Prepare one fixed synthetic timetable for repeated baseline matches.
 * @param {{board:ReturnType<import('./board-input.mjs').loadBoardInput>,
 * starts:StartStations, facilities:string[], clock:BoardClock, K:number, Q:number,
 * policyByRole?:{runner:"P01"|"P02"|"P04",hunter:"P01"|"P02"|"P03"},
 * regionConfig?:BoardRegionConfig,
 * mainMission?:{stationId:string,sampleOffset:number,deadlineOffset:number}}} settings
 */
export function createBoardMatch({board,starts,facilities,clock,K,Q,policyByRole={runner:'P01',hunter:'P01'},mainMission=null,regionConfig=null,mainNoticeOffsets=null,researchLoop=null}){
  if(!policyByRole||!['P01','P02','P04'].includes(policyByRole.runner)||!['P01','P02','P03'].includes(policyByRole.hunter))
    throw new TypeError('board policies');
  const policies={runner:policyByRole.runner,hunter:policyByRole.hunter};
  const policy=policies.runner==='P04'?'P04':policies.hunter==='P03'?'P03':policies.runner==='P02'||policies.hunter==='P02'?'P02':'P01';
  const {deadline,h0,T,W,V,waitSeconds}=clock;
  if(![deadline,h0,T,W,V,waitSeconds].every(n=>Number.isSafeInteger(n)&&n>0)||
    deadline>board.input.horizon||!Number.isSafeInteger(h0+T+W+V)||
    ![K,Q].every(n=>Number.isSafeInteger(n)&&n>0))throw new TypeError('board match clock or points');
  const table=structuredClone(board.input);
  const actions=createBoardActions({...board,input:table});
  const competition=new Set(board.competitionStations);
  if(!Array.isArray(starts.hunters)||starts.hunters.length!==2||
    ![starts.runner,...starts.hunters].every(s=>competition.has(s))||
    !Array.isArray(facilities)||new Set(facilities).size!==facilities.length||
    !Array.from(facilities).every(s=>competition.has(s)))throw new TypeError('board starts or facilities');
  if(mainMission!==null&&(!mainMission||Object.keys(mainMission).length!==3||
    !competition.has(mainMission.stationId)||!Number.isSafeInteger(mainMission.sampleOffset)||
    !Number.isSafeInteger(mainMission.deadlineOffset)||mainMission.sampleOffset<1||
    mainMission.sampleOffset>=mainMission.deadlineOffset||mainMission.deadlineOffset>T))
    throw new TypeError('board main mission');
  const mission=structuredClone(mainMission);
  if(mainNoticeOffsets!==null&&(!mission||!Array.isArray(mainNoticeOffsets)||!mainNoticeOffsets.length||
    !Array.from(mainNoticeOffsets).every((x,i,arr)=>Number.isSafeInteger(x)&&x>=mission.deadlineOffset&&x<T&&(i===0||x>arr[i-1]))))
    throw new TypeError('board main notice offsets');
  const noticeOffsets=structuredClone(mainNoticeOffsets);
  if(regionConfig!==null){
    const regions=regionConfig.regions,mapped=regions&&Object.values(regions).flat();
    if(Object.keys(regionConfig).some(k=>!['regions','publicationOffsets','observationDelaySeconds','maxAgeSeconds','missingOffsets','unverifiedOffsets'].includes(k))||
      !regions||!Object.keys(regions).length||Object.keys(regions).some(k=>!k.trim()||k==='null')||
      Object.values(regions).some(xs=>!Array.isArray(xs)||!xs.length||!Array.from(xs).every(Boolean))||
      new Set(mapped).size!==mapped.length||mapped.some(s=>!table.stations.includes(s))||
      board.competitionStations.some(s=>!mapped.includes(s))||!Array.isArray(regionConfig.publicationOffsets)||!regionConfig.publicationOffsets.length||
      !Array.from(regionConfig.publicationOffsets).every((x,i,a)=>Number.isSafeInteger(x)&&x>0&&x<T&&(i===0||x>a[i-1]))||
      !Number.isSafeInteger(regionConfig.observationDelaySeconds)||regionConfig.observationDelaySeconds<0||
      regionConfig.publicationOffsets.some(x=>x<=regionConfig.observationDelaySeconds)||
      !Number.isSafeInteger(regionConfig.maxAgeSeconds)||regionConfig.maxAgeSeconds<0||
      ['missingOffsets','unverifiedOffsets'].some(k=>regionConfig[k]!==undefined&&(!Array.isArray(regionConfig[k])||!Array.from(regionConfig[k]).every(x=>regionConfig.publicationOffsets.includes(x)))))
      throw new TypeError('board region config');
  }
  if(policyByRole.hunter==='P03'&&!regionConfig)throw new TypeError('P03 requires explicit board regions');
  const fixture={table,actions,rail:createRailTransitions(table),...(regionConfig?{p03:createP03(table,regionConfig.regions)}:{})};
  if(policy!=='P01'||regionConfig)fixture.p02=createP02(table,regionConfig?.regions??{});
  const research=researchLoop===null?null:validateResearchLoop({board,starts,clock,policyByRole,mainMission,mainNoticeOffsets,regionConfig,researchLoop});
  const captureDelay=1;
  const runtime={fixture,starts:structuredClone(starts),facilities:new Set(facilities),T,W,V,waitSeconds,captureDelay,mainMission:mission,...(noticeOffsets?{mainNoticeOffsets:noticeOffsets}:{}),
    ...(regionConfig?{regionConfig:structuredClone(regionConfig)}:{}),...(research?{research}: {})};
  const manifest=structuredClone({
    version:research?(research.eventMode?'phase5-event-research-v1':'phase5-four-station-research-v1'):mission?'phase4-board-main-visit-v1':`phase4-board-${policy.toLowerCase()}-v1`,
    movementAuditVersion:1,policy,...(policy==='P01'?{}:{policyByRole:policies}),...(mission?{mainMission:mission}:{}),...(noticeOffsets?{mainNoticeOffsets:noticeOffsets,mainNoticeVersion:1}:{}),clock:{deadline,h0,T,W,V,waitSeconds},K,Q,
    starts,facilities,competitionStations:board.competitionStations,stationCount:table.stations.length,
    ...(regionConfig?{regionConfig:structuredClone(regionConfig)}:{}),
    ...(research?{researchLoop:research.config}:{}),
    schedule:board.manifest,buffers:table.buffers,captureDelay,
    sourceHashes:board.sourceHashes,physicalScope:board.physicalScope,
    realTimetableVerified:board.realTimetableVerified
  });
  /**
   * @param {{teamCount:2|3,seed:number,encounter:'verified'|'denied'|'unknown',
   * readiness?:boolean[],safetyAt?:number|null,visitVerified?:boolean}} options safetyAt is relative to each inning start.
   */
  return function run({teamCount,seed,encounter,readiness,safetyAt=null,visitVerified=true,researchRunnerOrder=null,researchControls=null,h4Trace=false,regionContinuity=false}){
    if(![2,3].includes(teamCount)||research&&teamCount===3&&!research.allowThreeTeams||!Number.isInteger(seed)||seed<0||seed>0xffffffff||
      !['verified','denied','unknown'].includes(encounter)||typeof visitVerified!=='boolean'||
      (safetyAt!==null&&(!Number.isSafeInteger(safetyAt)||safetyAt<0||safetyAt>T)))
      throw new TypeError('board match scenario');
    if(researchRunnerOrder!==null&&(teamCount!==3||!research?.eventMode||!Array.isArray(researchRunnerOrder)||researchRunnerOrder.length!==3||new Set(researchRunnerOrder).size!==3||!researchRunnerOrder.every(t=>['A','B','C'].includes(t))))throw new TypeError('research runner order');
    if(researchControls!==null&&(!research?.eventMode||!(teamCount===2?researchControls?.allocation==='fixed'&&['AB','BA'].includes(researchControls?.rngOrder):['fixed','cycle-forward','cycle-reverse'].includes(researchControls?.allocation)&&['ABC','BCA','CAB'].includes(researchControls?.rngOrder))||![0,120,240].includes(researchControls?.phaseOffset)||deadline+researchControls.phaseOffset>table.horizon||Object.keys(researchControls).length!==3))throw new TypeError('research controls');
    const ready=readiness===undefined?Array(teamCount).fill(true):structuredClone(readiness);
    const config={matchId:`board-${policy.toLowerCase()}`,seed,encounter,readiness:ready,safetyAt,deadline:deadline+(researchControls?.phaseOffset??0),h0,K,Q,...(researchControls===null?{}:{researchControls:structuredClone(researchControls)}),
      policyByRole:policy==='P01'?null:policies,...(researchRunnerOrder===null?{}:{researchRunnerOrder:[...researchRunnerOrder]})};
    // Only the single-use B worker builds reserved scenarios. No caller option enables this.
    const reserved=seed>=200000&&seed<=200127;
    if(reserved&&!(typeof process!=='undefined'&&process.argv?.[1]===
        decodeURIComponent(new URL('../../experiments/phase5-design/final-b-worker.mjs',import.meta.url).pathname)&&
        research?.eventMode&&regionConfig&&h4Trace===true&&regionContinuity===true&&
        encounter==='verified'&&researchControls&&researchRunnerOrder===null&&
        safetyAt===null&&readiness===undefined&&visitVerified))
      throw new TypeError('reserved B worker only');
    const traceSeed=reserved||(seed>=100054&&seed<=100061);
    if(typeof h4Trace!=='boolean'||(h4Trace&&(!research?.eventMode||!traceSeed)))
      throw new TypeError('H4 development only');
    if(typeof regionContinuity!=='boolean'||(regionContinuity&&
        (!research?.eventMode||!regionConfig||!traceSeed)))
      throw new TypeError('region continuity development only');
    const audit=h4Trace?[]:null;
    const options={...runtime,visitVerified,...(audit?{h4Audit:audit}:{}),...(regionContinuity?{regionContinuity}:{})};
    const result=teamCount===2?runClockedPair(config,options):runThreeCycle(config,options);
    return {...(audit?{h4Trace:audit}:{}),manifest:structuredClone(manifest),scenario:{...(regionContinuity?{regionContinuity}:{}),teamCount,seed,encounter,readiness:ready,safetyAt,...(researchControls===null?{}:{researchControls:structuredClone(researchControls)}),...(researchRunnerOrder===null?{}:{researchRunnerOrder:[...researchRunnerOrder]}),...(mission||research?{visitVerified}:{})},result};
  };
}
