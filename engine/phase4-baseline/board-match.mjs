import {createBoardActions} from './board-actions.mjs';
import {createRailTransitions} from './rail-transitions.mjs';
import {runClockedPair} from './clocked-pair.mjs';
import {runThreeCycle} from './three-cycle.mjs';
import {createP02} from './p02-policy.mjs';

/** @typedef {{deadline:number,h0:number,T:number,W:number,V:number,waitSeconds:number}} BoardClock Integer seconds. */
/** @typedef {{runner:string,hunters:string[]}} StartStations Role-based synthetic placement. */
/**
 * Prepare one fixed synthetic timetable for repeated baseline matches.
 * @param {{board:ReturnType<import('./board-input.mjs').loadBoardInput>,
 * starts:StartStations, facilities:string[], clock:BoardClock, K:number, Q:number,
 * policyByRole?:{runner:"P01"|"P02",hunter:"P01"|"P02"}}} settings
 */
export function createBoardMatch({board,starts,facilities,clock,K,Q,policyByRole={runner:'P01',hunter:'P01'}}){
  if(!policyByRole||!['P01','P02'].includes(policyByRole.runner)||!['P01','P02'].includes(policyByRole.hunter))
    throw new TypeError('board policies');
  const policies={runner:policyByRole.runner,hunter:policyByRole.hunter};
  const usesP02=policies.runner==='P02'||policies.hunter==='P02';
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
  const fixture={table,actions,rail:createRailTransitions(table)};
  if(usesP02)fixture.p02=createP02(table,{});
  const captureDelay=1;
  const runtime={fixture,starts:structuredClone(starts),facilities:new Set(facilities),T,W,V,waitSeconds,captureDelay};
  const manifest=structuredClone({
    version:usesP02?'phase4-board-p02-v1':'phase4-board-p01-v1',
    policy:usesP02?'P02':'P01',...(usesP02?{policyByRole:policies}:{}),clock:{deadline,h0,T,W,V,waitSeconds},K,Q,
    starts,facilities,competitionStations:board.competitionStations,stationCount:table.stations.length,
    schedule:board.manifest,buffers:table.buffers,captureDelay,
    sourceHashes:board.sourceHashes,physicalScope:board.physicalScope,
    realTimetableVerified:board.realTimetableVerified
  });
  /**
   * @param {{teamCount:2|3,seed:number,encounter:'verified'|'denied'|'unknown',
   * readiness?:boolean[],safetyAt?:number|null}} options safetyAt is relative to each inning start.
   */
  return function run({teamCount,seed,encounter,readiness,safetyAt=null}){
    if(![2,3].includes(teamCount)||!Number.isInteger(seed)||seed<0||seed>0xffffffff||
      !['verified','denied','unknown'].includes(encounter)||
      (safetyAt!==null&&(!Number.isSafeInteger(safetyAt)||safetyAt<0||safetyAt>T)))
      throw new TypeError('board match scenario');
    const ready=readiness===undefined?Array(teamCount).fill(true):structuredClone(readiness);
    const config={matchId:usesP02?'board-p02':'board-p01',seed,encounter,readiness:ready,safetyAt,deadline,h0,K,Q,
      policyByRole:usesP02?policies:null};
    const result=teamCount===2?runClockedPair(config,runtime):runThreeCycle(config,runtime);
    return {manifest:structuredClone(manifest),scenario:{teamCount,seed,encounter,readiness:ready,safetyAt},result};
  };
}
