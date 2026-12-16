import {runInning} from './vertical-slice.mjs';
import {auditRuntimeMain} from './runtime-main-audit.mjs';
import {missionRank} from './mission-rank.mjs';
import {missionSettings,absoluteMissionRows,recordFreeMoves} from './mission-rows.mjs';
import {checkStart} from './readiness.mjs';
import {saveNormal} from './clocked-pair.mjs';
import {emptyLedger} from '../adjudication/adjudicate.mjs';
import {nextM1,independentAllocation,rankM1} from '../../experiments/three-team-d021-contract/contract.mjs';

const teams=['A','B','C'];
const tick=x=>Number.isSafeInteger(x)&&x>=0;
const totals=()=>Object.fromEntries(teams.map(t=>[t,0n]));
// Separate role selection stream; rejection avoids modulo bias.
function choose(candidates,rng){
  if(candidates.length===1)return {runner:candidates[0],rng};
  const limit=4294967296-4294967296%candidates.length;
  do{rng=(Math.imul(rng,1664525)+1013904223)>>>0;}while(rng>=limit);
  return {runner:candidates[rng%candidates.length],rng};
}
// Scores in units of 1/(2*T); coefficients are explicit research inputs.
export function runThreeCycle({seed,K,Q,matchId='three-fixture',deadline=60,h0=2,
  fixedReserve=0,unusedBuffer=0,encounter='verified',safetyAt=null,
  hunterStart='b',secondHunterStart='d',maxCycles=1,readiness=undefined,readinessRecords=null,missionByRunner=null,policyByRole=null,extendedRailFixture=false,missedTransferTeam=null,subPoint=0,researchRunnerOrder=null,researchControls=null},board=null){
  const {T=12,W=2,V=1}=board??{};
  const boardInnings=[];
  if(researchRunnerOrder!==null&&(!board?.research?.eventMode||maxCycles!==1||!Array.isArray(researchRunnerOrder)||researchRunnerOrder.length!==3||new Set(researchRunnerOrder).size!==3||!researchRunnerOrder.every(t=>teams.includes(t))))throw new TypeError('research runner order');
  if(researchControls!==null&&(!board?.research?.eventMode||maxCycles!==1||!['fixed','cycle-forward','cycle-reverse'].includes(researchControls?.allocation)||!['ABC','BCA','CAB'].includes(researchControls?.rngOrder)||![0,120,240].includes(researchControls?.phaseOffset)||Object.keys(researchControls).length!==3))throw new TypeError('research controls');
  if(!Number.isInteger(maxCycles)||maxCycles<1||maxCycles>10)throw new RangeError('fixture unit limit');
  if(readiness===undefined)readiness=Array(3*maxCycles).fill(true);
  if(
    (readinessRecords!==null&&!Array.isArray(readinessRecords))||!Number.isInteger(seed)||seed<0||seed>0xffffffff||!Number.isSafeInteger(K)||K<=0||
    !Number.isSafeInteger(Q)||Q<=0||typeof matchId!=='string'||!matchId||
    ![deadline,h0,fixedReserve,unusedBuffer].every(tick)||
    !Number.isSafeInteger(h0+T+W+V)||!Array.isArray(readiness)||readiness.length!==3*maxCycles||
    !Array.from(readiness).every(x=>typeof x==='boolean'))throw new TypeError('three fixture');
  const hard=deadline-fixedReserve-unusedBuffer,worst=BigInt(h0)+BigInt(T+W+V);
  let now=researchControls?.phaseOffset??0,rng=(seed^0x27d4eb2f)>>>0,ledger=emptyLedger();
  let resourceLedger=[];
  const rankRows=[];
  const history=[],innings=[],timeline=[],draws=[],runnerTotals=totals(),hunterTotals=totals();
  const serialize=x=>Object.fromEntries(teams.map(t=>[t,x[t].toString()]));
  const finish=(kind,reason)=>{
    const rank=rankM1({teams,history,runnerTotals,hunterTotals,normal:kind==='normal'});
    const baseRankGroups=rank.kind==='candidate-only'?rank.groups:null;
    const missionRanking=missionByRunner===null?null:missionRank({match:matchId,teams,T,K,Q,subPoint,normal:kind==='normal',innings:rankRows,ledger});
    return {kind,reason,now,history,innings,timeline,draws,ledger,
      scoreUnitDenominator:2*T,runnerTotals:serialize(runnerTotals),hunterTotals:serialize(hunterTotals),
      rankGroups:missionRanking?missionRanking.groups:baseRankGroups,
      ...(missionRanking?{baseRankGroups,missionRanking,resourceLedger}:{}),...(board?{boardInnings,resourceLedger}:{})};
  };
  for(let index=0;index<3*maxCycles;index++){
    const offer=nextM1({teams,history,remaining:BigInt(hard)-BigInt(now),worst});
    if(offer.kind==='normal-end')return finish('normal','no-additional-cycle-reserve');
    if(offer.kind!=='candidate-only')return finish('blocked','insufficient-cycle-reserve');
    const before=rng,selected=choose(offer.candidates,rng);
    const runner=researchRunnerOrder===null?selected.runner:researchRunnerOrder[index]; rng=selected.rng;
    if(!offer.candidates.includes(runner))throw new Error('ineligible research runner');
    const hunters=teams.filter(t=>t!==runner),inning='i'+(index+1);
    draws.push({inning,candidates:offer.candidates,rngBefore:before,rngAfter:rng,runner,...(researchRunnerOrder===null?{}:{researchOverride:true,randomCandidate:selected.runner})});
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
    const swapped=researchControls?.allocation==='cycle-forward'?runner==='B':researchControls?.allocation==='cycle-reverse'?runner!=='B':false;
    const inningBoard=board?{...board,matchId,start,...(researchControls===null?{}:{starts:{...board.starts,hunters:swapped?[...board.starts.hunters].reverse():[...board.starts.hunters]},researchRngOrder:researchControls.rngOrder})}:null;
    const played=runInning({seed,runner,inning,encounter,safetyAt,...settings,policyByRole,extendedRailFixture,missedTransferTeam,teamCount:3,hunterStart,secondHunterStart},
      inningBoard);
    const offset=board?0:start;
    const {mainPlan,missionRows}=absoluteMissionRows(played,start,settings);
    if(board||missionByRunner!==null){
      const moves=recordFreeMoves(resourceLedger,{match:matchId,inning,events:played.events.map(e=>({...e,at:e.at+offset}))});
      if(moves.kind!=='recorded')return finish('review-required','move-ledger-conflict');
      resourceLedger=moves.ledger;
    }
    const records=played.records.map(r=>({...r,matchId,occurredAt:r.occurredAt+offset,receivedAt:r.receivedAt+offset}));
    const safety=played.events.find(e=>e.kind==='safety');
    if(board)boardInnings.push({inning,runner,hunters,start,...(researchControls===null?{}:{hunterStations:Object.fromEntries(hunters.map((h,j)=>[h,inningBoard.starts.hunters[j]])),researchRngOrder:researchControls.rngOrder}),events:played.events,records,...(board.mainNoticeOffsets||board.research?{mainNotices:played.notices}:{}),...(board.research?{researchProposalTrace:played.researchProposalTrace,researchActions:played.researchActions,...(played.researchProposalTraces?{researchProposalTraces:played.researchProposalTraces}:{}),...(played.linkedSubPrivateOffers?{linkedSubPrivateOffers:played.linkedSubPrivateOffers}:{})}:{}),...(played.regionNotices?{regionNotices:played.regionNotices}:{}),...(played.hunterNotices?{hunterNotices:played.hunterNotices,runnerAvoidanceActions:played.runnerAvoidanceActions}:{})});
    const end=played.events.at(-1).at+offset,close=start+T+W;
    timeline.push({kind:'stop',inning,at:end},{kind:'close',inning,at:close});
    now=close+V;
    const scope={matchId,inningId:inning,teamIds:teams,systemIds:['S']};
    const config={inning,runner,hunters,systemActors:['S'],s:start,T,W,V,hard,now,closedThrough:close,mainPlan};
    const saved=saveNormal({scope,config,records,localSafety:safety?safety.at+offset:null,ledger,missionRows});
    if(board?.research?.mainEvidenceAuditMode)boardInnings.at(-1).mainEvidenceAudit=auditRuntimeMain({match:matchId,inning,revision:'r1',source:saved,mainPlan,missionRows,notices:played.notices,asOf:now});
    timeline.push({kind:'settlement',inning,at:now,status:saved.kind});
    if(saved.kind!=='settled')return finish('review-required',saved.reason??saved.why??saved.kind);
    const r=saved.result;
    // D030 numerator; cap has no capture allocation. For cap only, the
    // D021 reference requires a positive Q but distributes zero anyway.
    const pool=r.reason==='capture'?BigInt(Q)*BigInt(T-r.L):1n;
    const allocation=independentAllocation({teams,runner,source:saved,match:matchId,inning,revision:'r1',Q:pool});
    if(allocation.kind!=='candidate-only')return finish('review-required','allocation-hold');
    ledger=saved.ledger;
    runnerTotals[runner]+=2n*BigInt(K)*BigInt(r.L);
    for(const h of hunters)hunterTotals[h]+=allocation.pointsTwice[h];
    history.push(runner);
    rankRows.push({inning,runner,revision:'r1',source:saved});
    innings.push({inning,runner,hunters,...r,allocation:serialize(allocation.pointsTwice),
      notices:played.notices,records});
  }
  return finish('normal','completed-cycle');
}
