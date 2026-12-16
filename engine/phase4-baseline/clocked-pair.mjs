import {runInning} from './vertical-slice.mjs';
import {auditRuntimeMain} from './runtime-main-audit.mjs';
import {missionRank} from './mission-rank.mjs';
import {missionSettings,absoluteMissionRows,recordFreeMoves,mergeFixtureRows} from './mission-rows.mjs';
import {checkStart} from './readiness.mjs';
import {prepareStopInput} from '../../experiments/phase4-baseline/stop-input/bridge.mjs';
import {adjudicateInning,canReservePair,emptyLedger,settleWithBC,comparePairs} from '../adjudication/adjudicate.mjs';

// Step 2 research adapter. A normal-only gate prevents enabling B+C resolution.
export function saveNormal({scope,config,records,localSafety=null,ledger,revision='r1',missionRows=[]}){
  const prepared=prepareStopInput(scope,config,records,localSafety);
  if(prepared.kind!=='prepared')return {kind:'review-required',reason:prepared.reason,ledger,emitted:[]};
  const raw=missionRows.length?mergeFixtureRows(prepared.raw,missionRows,config):prepared.raw;
  if(new Set(raw.map(r=>JSON.stringify([r.actor,r.id]))).size!==raw.length)return {kind:'review-required',reason:'identity-conflict',ledger,emitted:[]};
  return savePreparedNormal({match:scope.matchId,revision,config:{...config,stop:prepared.stop},raw,ledger});
}
// Trusted research inputs only. No B+C resolution of a non-normal verdict.
export function savePreparedNormal({match,revision,config,raw,ledger}){
  const verdict=adjudicateInning(config,raw);
  if(verdict.kind!=='normal')return {kind:verdict.kind,reason:verdict.cause??verdict.why??'unresolved',ledger,emitted:[]};
  return settleWithBC({match,revision,config,raw,ledger});
}
const teams=['A','B'];
const tick=x=>Number.isSafeInteger(x)&&x>=0;

// Explicit fixture readiness, not proof of production readiness.
// No reuse of a first-inning confirmation for a later inning.
export function runClockedPair({matchId='clock-fixture',seed,encounter='verified',safetyAt=null,
  deadline=40,h0=2,fixedReserve=0,unusedBuffer=0,maxPairs=1,readiness=undefined,readinessRecords=null,missionByRunner=null,policyByRole=null,extendedRailFixture=false,missedTransferTeam=null,subPoint=0,K=8,researchControls=null},board=null){
  const {T=12,W=2,V=1}=board??{};
  if(!Number.isInteger(maxPairs)||maxPairs<1||maxPairs>10)throw new RangeError('fixture unit limit');
  if(readiness===undefined)readiness=Array(2*maxPairs).fill(true);
  if(
    (readinessRecords!==null&&!Array.isArray(readinessRecords))||typeof matchId!=='string'||!matchId||![deadline,h0,fixedReserve,unusedBuffer].every(tick)||
    !Array.isArray(readiness)||readiness.length!==2*maxPairs||!Array.from(readiness).every(x=>typeof x==='boolean'))
    throw new TypeError('fixture clock');
  if(researchControls!==null&&(!board?.research?.eventMode||maxPairs!==1||researchControls?.allocation!=='fixed'||!['AB','BA'].includes(researchControls?.rngOrder)||![0,120,240].includes(researchControls?.phaseOffset)||Object.keys(researchControls).length!==3))throw new TypeError('pair research controls');
  let now=researchControls?.phaseOffset??0,ledger=emptyLedger();
  const timeline=[],innings=[],rankRows=[],boardInnings=[];
  let resourceLedger=[];
  const finish=(kind,reason)=>{
    const baseWinner=kind==='normal'?comparePairs(innings,teams):null;
    if(missionByRunner===null)return {kind,reason,now,timeline,innings,ledger,winner:baseWinner,...(board?{boardInnings,resourceLedger}:{})};
    const missionRanking=missionRank({match:matchId,teams,T,K,subPoint,normal:kind==='normal',innings:rankRows,ledger});
    const groups=missionRanking.groups;
    return {kind,reason,now,timeline,innings,ledger,baseWinner,missionRanking,resourceLedger,
      winner:groups===null?null:groups[0].length>1?'tie':groups[0][0]};
  };
  if(!canReservePair(now,deadline,fixedReserve,unusedBuffer,T,h0,W,V))
    return finish('blocked','insufficient-pair-reserve');
  const hard=deadline-fixedReserve-unusedBuffer;
  for(let index=0;index<2*maxPairs;index++){
    if(index%2===0&&!canReservePair(now,deadline,fixedReserve,unusedBuffer,T,h0,W,V))
      return finish('normal','no-additional-pair-reserve');
    const runner=teams[index%2];
    const hunter=teams.find(t=>t!==runner),inning='i'+(index+1);
    const start=now+h0;
    timeline.push({kind:'prepare',inning,at:now,readyAt:start});
    const gate=checkStart({teams,matchId,inning,now,start,ready:readiness[index],receipts:readinessRecords});
    now=gate.at;
    if(gate.kind!=='start'){
      timeline.push({kind:'readiness-missing',inning,at:now,stage:gate.stage,reason:gate.reason});
      return finish('blocked','readiness-missing');
    }
    timeline.push({kind:'start',inning,at:now});
    const settings=missionSettings(missionByRunner,teams,runner);
    const played=runInning({seed,runner,inning,encounter,safetyAt,...settings,policyByRole,extendedRailFixture,missedTransferTeam},
      board?{...board,matchId,start,...(researchControls===null?{}:{researchRngOrder:researchControls.rngOrder})}:null);
    const offset=board?0:start;
    const {mainPlan,missionRows}=absoluteMissionRows(played,start,settings);
    if(board||missionByRunner!==null){
      const moves=recordFreeMoves(resourceLedger,{match:matchId,inning,events:played.events.map(e=>({...e,at:e.at+offset}))});
      if(moves.kind!=='recorded')return finish('review-required','move-ledger-conflict');
      resourceLedger=moves.ledger;
    }
    const records=played.records.map(r=>({...r,matchId,occurredAt:r.occurredAt+offset,receivedAt:r.receivedAt+offset}));
    const safety=played.events.find(e=>e.kind==='safety');
    if(board)boardInnings.push({inning,runner,hunters:[hunter],start,events:played.events,records,...(board.mainNoticeOffsets||board.research?{mainNotices:played.notices}:{}),...(board.research?{researchProposalTrace:played.researchProposalTrace,researchActions:played.researchActions,...(played.researchProposalTraces?{researchProposalTraces:played.researchProposalTraces}:{}),...(played.linkedSubPrivateOffers?{linkedSubPrivateOffers:played.linkedSubPrivateOffers}:{})}:{}),...(played.regionNotices?{regionNotices:played.regionNotices}:{}),...(played.hunterNotices?{hunterNotices:played.hunterNotices,runnerAvoidanceActions:played.runnerAvoidanceActions}:{})});
    // Hold the reserved window even after an early stop. No credit for
    // unused time yet; cap/receipt/settlement are distinct timestamps.
    const end=played.events.at(-1).at+offset;
    const close=start+T+W;
    const settle=close+V;
    timeline.push({kind:'stop',inning,at:end});
    timeline.push({kind:'close',inning,at:close});
    now=settle;
    const scope={matchId,inningId:inning,teamIds:teams,systemIds:['S']};
    const config={inning,runner,hunters:[hunter],systemActors:['S'],s:start,T,W,V,
      hard,now,closedThrough:close,mainPlan};
    const saved=saveNormal({scope,config,records,localSafety:safety?safety.at+offset:null,ledger,missionRows});
    if(board?.research?.mainEvidenceAuditMode)boardInnings.at(-1).mainEvidenceAudit=auditRuntimeMain({match:matchId,inning,revision:'r1',source:saved,mainPlan,missionRows,notices:played.notices,asOf:now});
    ledger=saved.ledger;
    timeline.push({kind:'settlement',inning,at:now,status:saved.kind});
    if(saved.kind!=='settled')return finish('review-required',saved.reason??saved.why??saved.kind);
    rankRows.push({inning,runner,revision:'r1',source:saved});
    innings.push({inning,runner,hunter,pairId:'pair-'+(Math.floor(index/2)+1),...saved.result});
  }
  return finish('normal','completed-pair');
}
