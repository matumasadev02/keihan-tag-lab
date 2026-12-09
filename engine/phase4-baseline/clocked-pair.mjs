import {runInning} from './vertical-slice.mjs';
import {checkStart} from './readiness.mjs';
import {prepareStopInput} from '../../experiments/phase4-baseline/stop-input/bridge.mjs';
import {adjudicateInning,canReservePair,emptyLedger,settleWithBC,comparePairs} from '../adjudication/adjudicate.mjs';

// Step 2 research adapter. A normal-only gate prevents enabling B+C resolution.
export function saveNormal({scope,config,records,localSafety=null,ledger,revision='r1'}){
  const prepared=prepareStopInput(scope,config,records,localSafety);
  if(prepared.kind!=='prepared')return {kind:'review-required',reason:prepared.reason,ledger,emitted:[]};
  return savePreparedNormal({match:scope.matchId,revision,config:{...config,stop:prepared.stop},raw:prepared.raw,ledger});
}
// Trusted research inputs only. No B+C resolution of a non-normal verdict.
export function savePreparedNormal({match,revision,config,raw,ledger}){
  const verdict=adjudicateInning(config,raw);
  if(verdict.kind!=='normal')return {kind:verdict.kind,reason:verdict.cause??verdict.why??'unresolved',ledger,emitted:[]};
  return settleWithBC({match,revision,config,raw,ledger});
}
const teams=['A','B'];
const T=12,W=2,V=1;
const tick=x=>Number.isSafeInteger(x)&&x>=0;

// Explicit fixture readiness, not proof of production readiness.
// No reuse of a first-inning confirmation for a later inning.
export function runClockedPair({matchId='clock-fixture',seed,encounter='verified',safetyAt=null,
  deadline=40,h0=2,fixedReserve=0,unusedBuffer=0,maxPairs=1,readiness=undefined,readinessRecords=null}){
  if(!Number.isInteger(maxPairs)||maxPairs<1||maxPairs>10)throw new RangeError('fixture unit limit');
  if(readiness===undefined)readiness=Array(2*maxPairs).fill(true);
  if(
    (readinessRecords!==null&&!Array.isArray(readinessRecords))||typeof matchId!=='string'||!matchId||![deadline,h0,fixedReserve,unusedBuffer].every(tick)||
    !Array.isArray(readiness)||readiness.length!==2*maxPairs||!Array.from(readiness).every(x=>typeof x==='boolean'))
    throw new TypeError('fixture clock');
  let now=0,ledger=emptyLedger();
  const timeline=[],innings=[];
  const finish=(kind,reason)=>({kind,reason,now,timeline,innings,ledger,
    winner:kind==='normal'?comparePairs(innings,teams):null});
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
    const relative=runInning({seed,runner,inning,encounter,safetyAt});
    const records=relative.records.map(r=>({...r,matchId,occurredAt:r.occurredAt+start,receivedAt:r.receivedAt+start}));
    const safety=relative.events.find(e=>e.kind==='safety');
    // Hold the reserved window even after an early stop. No credit for
    // unused time yet; cap/receipt/settlement are distinct timestamps.
    const end=relative.events.at(-1).at+start;
    const close=start+T+W;
    const settle=close+V;
    timeline.push({kind:'stop',inning,at:end});
    timeline.push({kind:'close',inning,at:close});
    now=settle;
    const scope={matchId,inningId:inning,teamIds:teams,systemIds:['S']};
    const config={inning,runner,hunters:[hunter],systemActors:['S'],s:start,T,W,V,
      hard,now,closedThrough:close,mainPlan:[]};
    const saved=saveNormal({scope,config,records,localSafety:safety?safety.at+start:null,ledger});
    ledger=saved.ledger;
    timeline.push({kind:'settlement',inning,at:now,status:saved.kind});
    if(saved.kind!=='settled')return finish('review-required',saved.reason??saved.why??saved.kind);
    innings.push({inning,runner,hunter,pairId:'pair-'+(Math.floor(index/2)+1),...saved.result});
  }
  return finish('normal','completed-pair');
}
