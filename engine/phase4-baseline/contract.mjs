// Step 1 research contract; not a new adopted rule or a live movement engine.
export const VERSION = 'phase4-step1-v1';
const id = x => typeof x === 'string' && x.trim() !== '';
const tick = x => Number.isSafeInteger(x) && x >= 0;
const oneOf = (x, xs) => xs.includes(x);
const exact = (x, fields) => x !== null && typeof x === 'object' &&
  Object.getPrototypeOf(x) === Object.prototype &&
  Object.keys(x).length === fields.length && fields.every(k => Object.hasOwn(x,k));
const fields = {
  station: ['mode','stationId','readyAt'],
  waiting: ['mode','stationId','until'],
  transfer: ['mode','stationId','readyAt'],
  'on-train': ['mode','tripId','fromStationId','toStationId','arrivalAt'],
  walking: ['mode','linkId','fromStationId','toStationId','arrivalAt']
};
export function validatePosition(p) {
  if (!p || !Object.hasOwn(fields,p.mode) || !exact(p,fields[p.mode])) return false;
  if (oneOf(p.mode,['station','transfer'])) return id(p.stationId) && tick(p.readyAt);
  if (p.mode === 'waiting') return id(p.stationId) && tick(p.until);
  return id(p[p.mode === 'on-train' ? 'tripId' : 'linkId']) &&
    id(p.fromStationId) && id(p.toStationId) && p.fromStationId !== p.toStationId && tick(p.arrivalAt);
}
// Only the scheduler may open a new decision boundary. A committed leg cannot
// be cancelled by a policy merely because its destination is visible.
export function nextBoundary(position, at) {
  if (!validatePosition(position) || !tick(at)) throw new TypeError('position/time');
  const due = position.mode === 'waiting' ? position.until :
    oneOf(position.mode,['station','transfer']) ? position.readyAt : position.arrivalAt;
  if (due < at && position.mode !== 'station') throw new RangeError('missed boundary');
  const kind = {station:'decision',waiting:'wait-complete',transfer:'transfer-ready',
    'on-train':'train-arrival',walking:'walk-arrival'}[position.mode];
  return { at: Math.max(at,due), kind };
}
// The scheduler supplies pre-authorized public/own views, never raw world
// state. This deliberately small v1 omits mission payloads and opponent truth.
export function policyInput({teamId, at, role, ownPosition, publishedLocations, actionHints, mainNotices=[],regionNotices=[]},allowedRegions=['west','east']) {
  if (!id(teamId) || !tick(at) || !oneOf(role,['runner','hunter']) || !validatePosition(ownPosition) ||
      !Array.isArray(publishedLocations) || !Array.isArray(actionHints) || !Array.isArray(mainNotices)||!Array.isArray(regionNotices)) throw new TypeError('policy input');
  const locations = Array.from(publishedLocations, x => {
    if (!exact(x,['teamId','stationId','observedAt','receivedAt']) || !id(x.teamId) ||
        !id(x.stationId) || !tick(x.observedAt) || !tick(x.receivedAt) ||
        x.observedAt > x.receivedAt || x.receivedAt > at) throw new TypeError('public location');
    return {...x};
  });
  const hints = Array.from(actionHints,x => {
    if (!exact(x,['actionId','kind','destination']) || !id(x.actionId) ||
        !oneOf(x.kind,['wait','route-query']) ||
        (x.kind === 'wait' ? x.destination !== null : !id(x.destination)))
      throw new TypeError('action hint');
    return {...x};
  });
  if (new Set(hints.map(x=>x.actionId)).size !== hints.length) throw new TypeError('duplicate action');
  const notices = Array.from(mainNotices,n=>{
    if(role!=='hunter'||!exact(n,['tick','publicPhase','main','safetyNotice','status','attributes'])||
      !tick(n.tick)||n.tick>at||n.publicPhase!=='running'||n.safetyNotice!==null||
      !exact(n.main,['id','kind','condition','deadline'])||!id(n.main.id)||!id(n.main.kind)||
      typeof n.main.condition!=='string'||!tick(n.main.deadline)||n.main.deadline>n.tick||
      !oneOf(n.status,['achieved','failed','pending'])||!Array.isArray(n.attributes)||
      !Array.from(n.attributes).every(a=>a==='station-zone')||
      (n.status!=='failed'&&n.attributes.length!==0))throw new TypeError('main notice');
    return {...n,main:{...n.main},attributes:[...n.attributes]};
  });
  const regions=Array.from(regionNotices,n=>{
    if(role!=='hunter'||!exact(n,['slot','teamId','region','observedAt'])||!tick(n.slot)||n.slot>at||!id(n.teamId)||n.teamId===teamId||
      (n.region===null?n.observedAt!==null:(!oneOf(n.region,allowedRegions)||!tick(n.observedAt)||n.observedAt>n.slot)))throw new TypeError('region notice');
    return {...n};
  });
  if(regions.length>1)throw new TypeError('latest region only');
  // Canonical ordering is part of the fixed policy interface.
  const cmp = (a,b) => a < b ? -1 : a > b ? 1 : 0;
  locations.sort((a,b)=>cmp(a.teamId,b.teamId)||a.observedAt-b.observedAt||
    a.receivedAt-b.receivedAt||cmp(a.stationId,b.stationId));
  hints.sort((a,b)=>cmp(a.actionId,b.actionId));
  notices.sort((a,b)=>a.tick-b.tick||cmp(a.main.id,b.main.id)||cmp(a.main.kind,b.main.kind)||
    cmp(a.main.condition,b.main.condition)||a.main.deadline-b.main.deadline||cmp(a.status,b.status)||
    cmp(JSON.stringify(a.attributes),JSON.stringify(b.attributes)));
  return {version:VERSION,teamId,at,role,ownPosition:{...ownPosition},publishedLocations:locations,actionHints:hints,mainNotices:notices,regionNotices:regions};
}
// The synthetic witness is explicit fixture data, not evidence from routing
// or inferred actual location. No report when no encounter is witnessed.
export function syntheticReport({witness, hunter, runner, at, delay, seq, matchId, inningId, reportId}) {
  if (![at,delay,seq,at+delay].every(tick) || ![hunter,runner,matchId,inningId,reportId].every(id) ||
      hunter === runner || !exact(witness,['stationId','hunter','runner','at','facility','encounter','location','error','communication','verified']) ||
      !id(witness.stationId) || witness.hunter !== hunter || witness.runner !== runner || witness.at !== at ||
      !oneOf(witness.facility,['permitted','prohibited','unknown']) ||
      !oneOf(witness.encounter,['verified','denied','unknown']) ||
      !oneOf(witness.location,['same','different','unknown']) ||
      !oneOf(witness.error,['bounded','unknown']) ||
      !oneOf(witness.communication,['available','missing']) ||
      !oneOf(witness.verified,[true,false,null])) throw new TypeError('synthetic witness');
  if (witness.encounter === 'denied') return null;
  const classification = witness.communication !== 'available' ? 'hold' :
    witness.verified === false || witness.facility === 'prohibited' || witness.location === 'different' ? 'invalid' :
    witness.verified === true && witness.facility === 'permitted' && witness.encounter === 'verified' &&
      witness.location === 'same' && witness.error === 'bounded' ? 'eligible' : 'hold';
  return {contractVersion:'phase4-input-v1',type:'event',id:reportId,matchId,inningId,ownerId:hunter,
    kind:'capture-report',occurredAt:at,receivedAt:at+delay,receiptSequence:seq,
    payload:{classification,stationId:witness.stationId}};
}
