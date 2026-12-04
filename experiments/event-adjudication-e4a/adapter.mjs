// Research-only adapter: synthetic trusted receipts, no actual authentication or dispatch.
import {adjudicate} from '../event-adjudication-e2/reducer.mjs';
import {replayLifecycle,settle} from '../event-adjudication-e3/lifecycle.mjs';
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const id=x=>{if(typeof x!=='string'||!x)throw new TypeError('identifier');return x;};
const tick=x=>{if(!Number.isSafeInteger(x)||x<0)throw new RangeError('tick');return x;};
const add=(...xs)=>tick(xs.reduce((a,b)=>a+b,0));
const canonical=x=>{
  if(x===null||typeof x==='string'||typeof x==='boolean')return JSON.stringify(x);
  if(typeof x==='number'&&Number.isSafeInteger(x))return JSON.stringify(x);
  if(Array.isArray(x))return '['+x.map(canonical).join(',')+']';
  if(x&&typeof x==='object'&&Object.getPrototypeOf(x)===Object.prototype)
    return '{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}';
  throw new TypeError('noncanonical input');
};
const systemKinds=new Set(['offer','generation-failed','sub-interrupt']);
const runnerKinds=new Set(['main-achieve','request','accept','reject','abandon','sub-achieve']);
const knownKinds=new Set(['capture',...systemKinds,...runnerKinds]);
// Input actor/role/authorization and gate are already verified by the external trusted log.
// Use one actor+id namespace for every event kind; map to E3's single ID using a tuple.
export function normalizeLog({inning,s,T,W,V,now,hard,stop=null,runner,hunters,systemActors,mainPlan}, raw){
  id(inning);id(runner);
  for(const n of [s,T,W,V,now,hard])tick(n);
  if(!T||hard<s||!Array.isArray(hunters)||![1,2].includes(hunters.length)||
     !Array.isArray(systemActors)||!systemActors.length)throw new RangeError('roles');
  const actors=[runner,...hunters,...systemActors].map(id);
  if(new Set(actors).size!==actors.length)throw new RangeError('role overlap');
  if(!Array.isArray(mainPlan))throw new TypeError('main plan');
  const mainIds=new Set(mainPlan.map(m=>id(m.id)));
  if(stop!==null){
    tick(stop.tick);
    if(stop.tick<s||stop.tick>now||!['capture','safety','external'].includes(stop.kind))throw new RangeError('stop');
  }
  const bound=Math.min(add(s,T),hard,stop?.tick??add(s,T));
  const bySeq=new Map(),audit=[],rows=[];
  const note=(e,why)=>audit.push({actor:typeof e.actor==='string'?e.actor:null,id:typeof e.id==='string'?e.id:null,
    seq:Number.isSafeInteger(e.seq)?e.seq:null,why});
  for(const x of raw){
    if(x.gate!==true){note(x,'gate');continue;}
    const e={actor:id(x.actor),id:id(x.id),inning:id(x.inning),kind:id(x.kind),
      target:x.target??null,tick:tick(x.tick),latest:tick(x.latest??x.tick),receipt:tick(x.receipt),seq:tick(x.seq),
      verdict:x.verdict,resolvedAt:x.verdict==='pending'?null:tick(x.resolvedAt),
      parent:x.parent??null,onParentEnd:x.onParentEnd??[],deadline:x.deadline??null,
      challengeLength:x.challengeLength??null,cause:x.cause??null,attribution:x.attribution??'undetermined'};
    if(e.target!==null)id(e.target);
    if(e.parent!==null)id(e.parent);
    if(e.deadline!==null)tick(e.deadline);
    if(e.challengeLength!==null)tick(e.challengeLength);
    if(e.cause!==null)id(e.cause);
    if(!Array.isArray(e.onParentEnd)||!['verified','invalid','pending'].includes(e.verdict)||
      e.latest<e.tick||e.receipt>now||
      (e.resolvedAt!==null&&(e.resolvedAt<e.receipt||e.resolvedAt>now))||
      !['player','non-player','undetermined'].includes(e.attribution))throw new RangeError('trusted record');
    e.onParentEnd=[...new Set(e.onParentEnd.map(id))].sort();
    const signature=canonical(e);
    if(bySeq.has(e.seq)){if(bySeq.get(e.seq)!==signature)throw new RangeError('receipt seq collision');continue;}
    bySeq.set(e.seq,signature);rows.push(e);
  }
  rows.sort((a,b)=>cmp(a.seq,b.seq));
  for(let i=1;i<rows.length;i++)if(rows[i-1].receipt>rows[i].receipt)throw new RangeError('receipt/seq order');
  const seen=new Map(),exact=[],uncertain=[],e2=[];
  for(const e of rows){
    if(e.inning!==inning){note(e,'old-inning');continue;}
    const key=canonical([e.actor,e.id]);
    const {seq,receipt,resolvedAt,verdict,...payload}=e, signature=canonical(payload);
    if(seen.has(key)){note(e,seen.get(key)===signature?'retry':'id-conflict');continue;}
    seen.set(key,signature);
    if(!knownKinds.has(e.kind)||
      (e.kind==='capture'?!hunters.includes(e.actor):systemKinds.has(e.kind)?!systemActors.includes(e.actor):e.actor!==runner)||
      (e.kind!=='capture'&&e.target===null)||(e.kind==='main-achieve'&&!mainIds.has(e.target))){
      note(e,'scope');continue;
    }
    if(e.latest<s){note(e,'before-start');continue;}
    if(e.tick>e.receipt){note(e,'future');continue;}
    if(e.receipt>add(e.latest,W)){note(e,'late');continue;}
    const lo=Math.max(e.tick,s,e.receipt-W),hi=Math.min(e.latest,e.receipt);
    if(lo>hi||lo>bound){note(e,'outside-window');continue;}
    const due=add(lo,W,V);
    if(e.verdict==='invalid'&&e.resolvedAt<=due){note(e,'invalid');continue;}
    // E2 sees main binary claims plus capture evidence; E3 owns mission lifecycle.
    if(e.kind==='capture'||e.kind==='main-achieve'){
      e2.push({gate:true,id:e.id,actor:e.actor,inning:e.inning,kind:e.kind==='capture'?'capture':'achieve',
        target:e.target,tick:e.tick,latest:e.latest,receipt:e.receipt,seq:e.seq,verdict:e.verdict,resolvedAt:e.resolvedAt});
    }
    if(e.tick!==e.latest||e.verdict!=='verified'||e.resolvedAt>due){
      uncertain.push({key,kind:e.kind,lo,hi});continue;
    }
    if(e.kind==='capture')continue;
    exact.push({inning:e.inning,id:key,seq:e.seq,t:e.tick,kind:e.kind,target:e.target,
      parent:e.parent,onParentEnd:e.onParentEnd,deadline:e.deadline,challengeLength:e.challengeLength,
      cause:e.cause,attribution:e.attribution});
  }
  audit.sort((a,b)=>cmp(canonical(a),canonical(b)));
  return {exact,uncertain,e2,audit};
}
// Pending or disputed records do not modify the ledger. Normal settlement only.
// E3 end effects are research annotations, not score, money, penalties or role dispatch.
export function integrate({match,revision,config,raw,ledger}){
  id(match);id(revision);
  const {inning,s,T,W,V,now,closedThrough,hard,stop=null,hunters,mainPlan}=config;
  tick(closedThrough);
  const log=normalizeLog(config,raw);
  const e2=adjudicate({inning,s,T,W,V,now,closedThrough,hard,stop,hunters,
    missions:mainPlan.map(m=>({...m,type:'main'}))},log.e2);
  const blocked=(kind,why,extra={})=>({kind,why,ledger,emitted:[],e2,audit:log.audit,...extra});
  if(e2.kind==='pending')return blocked('pending','watermark');
  // Never treat an uncertain terminal or exceptional inning as a normal completed pair.
  if(e2.kind!=='normal')return blocked('review-required','e2-exception');
  // E2 may regard binary duplicate achievement as redundant. E3 cares about its time.
  // Conservatively block any uncertain noncapture operation that could precede terminal.
  const unresolved=log.uncertain.filter(e=>e.kind!=='capture'&&e.lo<e2.terminal);
  if(unresolved.length)return blocked('review-required','uncertain-lifecycle',{unresolved});
  const life=replayLifecycle({inning,start:s,terminal:e2.terminal,reason:e2.reason,mainPlan},log.exact);
  if(life.sub.some(x=>x.result?.status==='unresolved'))return blocked('review-required','lifecycle-conflict',{life});
  const actual=new Map(life.main.map(m=>[m.id,m.result?.status??m.phase]));
  if(e2.missionResults.some(m=>actual.get(m.id)!==m.status))
    return blocked('review-required','main-disagreement',{life});
  const result={kind:'normal',reason:e2.reason,terminal:e2.terminal,L:e2.L,T:e2.T,score:e2.score,
    captureTeams:e2.captureTeams,main:life.main,sub:life.sub};
  const effects=life.effects.map(({id,...payload})=>({id,payload:{kind:'research-end-record',...payload}}));
  // Audit and receipt timing are not settlement identity; canonical semantic state is.
  // Changed final semantic state cannot overwrite a settlement; caller uses correct().
  const key=canonical([match,inning]);
  const existing=ledger.settlements.find(x=>x.key===key);
  const normalizedEffects=effects.slice().sort((a,b)=>cmp(a.id,b.id));
  if(existing&&canonical(existing.payload)!==canonical({revision,result,effects:normalizedEffects}))
    return blocked('review-required','settlement-conflict',{life});
  const saved=settle(ledger,{match,inning,revision,result,effects});
  return {kind:'settled',...saved,result,e2,life,audit:log.audit};
}
