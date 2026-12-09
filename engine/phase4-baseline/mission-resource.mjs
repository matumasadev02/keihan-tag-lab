import {recordFreeMoves,mergeFixtureRows} from './mission-rows.mjs';
export {recordFreeMoves} from './mission-rows.mjs';
import {missionPlan} from './region-evidence.mjs';
import {runInning} from './vertical-slice.mjs';
import {savePreparedNormal} from './clocked-pair.mjs';
import {prepareStopInput} from '../../experiments/phase4-baseline/stop-input/bridge.mjs';
import * as api from '../adjudication/adjudicate.mjs';
import {inspect} from '../../experiments/phase3-submission-r2/offer-history.mjs';

const tick=x=>Number.isSafeInteger(x)&&x>=0;
// D033 offline projection of the current direct normal settlement.
// Never authorizes a historical or live request.
export function projectSubWait({config,raw,source,waitSeconds}){
  if(!tick(waitSeconds))throw new RangeError('waitSeconds');
  const history=inspect(api,config,raw,source);
  if(history.kind!=='offline-verified')return {kind:'hold'};
  const releases=source.result.sub.map(s=>({generation:s.id,at:s.result.t,status:s.result.status}));
  const offers=history.offers.map(o=>{
    const r=source.result.sub.find(s=>s.id===o.gen).result;
    const waived=r.attribution==='non-player'&&['invalid','interrupted'].includes(r.status);
    const until=o.t+waitSeconds;
    if(!tick(until))throw new RangeError('wait overflow');
    return {generation:o.gen,offeredAt:o.t,until,waived};
  });
  const releaseAt=Math.max(config.s,...releases.map(r=>r.at));
  const waitUntil=Math.max(config.s,...offers.filter(o=>!o.waived).map(o=>o.until));
  return {kind:'offline-verified',offers,releases,releaseAt,waitUntil,
    requestFrom:Math.max(releaseAt,waitUntil),authorization:false};
}

export function runMissionResourceFixture({seed=42,runner='A',inning='i1',match='mission-fixture',teamCount=2,
  encounter='denied',safetyAt=null,mainPlan=[],missionRows=[],waitSeconds=6,regionOptions=null,visitMission=false,visitVerified=true,subScript=null,
  ledger=api.emptyLedger(),resourceLedger=[]}={}){
  const teams=teamCount===3?['A','B','C']:['A','B'];
  const hunters=teams.filter(t=>t!==runner);
  if((visitMission&&(mainPlan.length||missionRows.length))||(subScript!==null&&missionRows.length))throw new TypeError('mixed mission fixtures');
  const played=runInning({seed,runner,inning,teamCount,encounter,safetyAt,regionOptions,visitMission,visitVerified,subScript,subWait:waitSeconds});
  if(visitMission){mainPlan=missionPlan();missionRows=played.generatedMissionRows;}
  if(subScript!==null)missionRows=[...missionRows,...played.subRows].sort((a,b)=>a.receipt-b.receipt||a.seq-b.seq).map((r,i)=>({...r,seq:i+1}));
  const scope={matchId:match,inningId:inning,teamIds:teams,systemIds:['S']};
  const config={inning,runner,hunters,systemActors:['S'],s:0,T:12,W:2,V:1,hard:17,now:15,
    closedThrough:14,mainPlan};
  const moves=recordFreeMoves(resourceLedger,{match,inning,events:played.events});
  if(moves.kind!=='recorded')return {kind:'hold',reason:'move-ledger-conflict',ledger,
    resource:{pointsEnabled:false,safetyExitAllowed:true,ledger:resourceLedger},rank:null,wait:{kind:'hold'}};
  const resource={pointsEnabled:false,safetyExitAllowed:true,ledger:moves.ledger};
  const records=played.records.map(r=>({...r,matchId:match}));
  const local=played.events.find(e=>e.kind==='safety');
  const prepared=prepareStopInput(scope,config,records,local?.at??null);
  const held=reason=>({kind:'hold',reason,ledger,resource,rank:null,wait:{kind:'hold'}});
  if(prepared.kind!=='prepared')return held(prepared.reason);
  const cfg={...config,stop:prepared.stop};
  const raw=mergeFixtureRows(prepared.raw,missionRows,cfg);
  // Cross-stream identity collisions cannot be silently treated as retries.
  if(new Set(raw.map(r=>JSON.stringify([r.actor,r.id]))).size!==raw.length)return held('identity-conflict');
  const source=savePreparedNormal({match,revision:'r1',config:cfg,raw,ledger});
  if(source.kind!=='settled')return held(source.reason??source.kind);
  const wait=projectSubWait({config:cfg,raw,source,waitSeconds});
  return {kind:'settled',source,ledger:source.ledger,resource,wait,rank:null,...(visitMission?{generatedMissionRows:played.generatedMissionRows,notices:played.notices}:{}),
    ...(regionOptions?{regionNotices:played.regionNotices}:{}),...(subScript!==null?{subTrace:played.subTrace}: {})};
}
