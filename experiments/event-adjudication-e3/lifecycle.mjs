// Research only. Inputs are exact, authenticated, closed, normalized synthetic records.
// Does not decide evidence validity, physical stop or terminal from raw communications.
const tick=(x)=>{if(!Number.isSafeInteger(x)||x<0)throw new RangeError('tick');return x;};
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const str=(x)=>{if(typeof x!=='string'||!x)throw new TypeError('identifier');return x;};
const canonical=(x)=>{
  if(x===null||typeof x==='string'||typeof x==='boolean')return JSON.stringify(x);
  if(typeof x==='number'&&Number.isSafeInteger(x))return JSON.stringify(x);
  if(Array.isArray(x))return '['+x.map(canonical).join(',')+']';
  if(x&&typeof x==='object'&&Object.getPrototypeOf(x)===Object.prototype)
    return '{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}';
  throw new TypeError('noncanonical value');
};
const clone=x=>JSON.parse(canonical(x));
const identity=(...args)=>canonical(args);
const terminalReason=(phase,deadline,t,reason)=>{
  if(reason==='exception')return 'interrupted';
  if(reason==='cap'&&deadline===t)return phase==='active'?'failed':phase==='presented'?'offer-expired':'invalid';
  return 'expired';
};
// Non-overlapping main plan is a prevalidated public schedule, not a generator.
export function replayLifecycle({inning,start,terminal,reason,mainPlan}, events){
  str(inning);tick(start);tick(terminal);
  if(terminal<start||!['cap','capture','exception'].includes(reason))throw new RangeError('terminal');
  const plan=mainPlan.map(m=>({id:str(m.id),start:tick(m.start),deadline:tick(m.deadline)}))
    .sort((a,b)=>cmp(a.start,b.start)||cmp(a.id,b.id));
  const main=new Map(),sub=new Map(),audit=[],effects=[];
  for(let i=0;i<plan.length;i++){
    const m=plan[i];
    if(main.has(m.id)||m.start<start||m.deadline<=m.start||(i&&plan[i-1].deadline>m.start))
      throw new RangeError('main plan');
    main.set(m.id,{...m,phase:'scheduled'});
  }
  const allowed=new Set(['main-achieve','request','offer','generation-failed','accept','reject','abandon','sub-achieve','sub-interrupt']);
  const bySeq=new Map(),rows=[];
  for(const raw of events){
    // Caller is responsible for authorization and evidence. Only explicit allowed fields enter reducer.
    const e={inning:str(raw.inning),id:str(raw.id),seq:tick(raw.seq),t:tick(raw.t),
      kind:str(raw.kind),target:str(raw.target),parent:raw.parent??null,
      onParentEnd:raw.onParentEnd??[],deadline:raw.deadline??null,challengeLength:raw.challengeLength??null,
      cause:raw.cause??null,attribution:raw.attribution??'undetermined'};
    if(!allowed.has(e.kind)||!Array.isArray(e.onParentEnd)||
       !['undetermined','non-player','player'].includes(e.attribution))throw new RangeError('event');
    if(e.parent!==null)str(e.parent);
    e.onParentEnd=[...new Set(e.onParentEnd.map(str))].sort();
    if(e.deadline!==null)tick(e.deadline);
    if(e.challengeLength!==null)tick(e.challengeLength);
    if(e.cause!==null)str(e.cause);
    const sig=canonical(e);
    if(bySeq.has(e.seq)){if(bySeq.get(e.seq)!==sig)throw new RangeError('seq collision');continue;}
    bySeq.set(e.seq,sig);rows.push(e);
  }
  const note=(e,why)=>audit.push({id:e.id,seq:e.seq,why});
  rows.sort((a,b)=>cmp(a.seq,b.seq));
  const seen=new Map(),valid=[];
  for(const e of rows){
    if(e.inning!==inning){note(e,'old-inning');continue;}
    const {seq,...payload}=e, sig=canonical(payload);
    if(seen.has(e.id)){note(e,seen.get(e.id)===sig?'retry':'id-conflict');continue;}
    seen.set(e.id,sig);
    if(e.t<start||e.t>=terminal){note(e,'outside-competition');continue;}
    valid.push(e);
  }
  valid.sort((a,b)=>cmp(a.t,b.t)||cmp(a.seq,b.seq));
  let held=null;
  const end=(entity,type,status,t,cause,attribution='undetermined')=>{
    if(entity.phase==='ended')throw new Error('double end');
    entity.phase='ended';entity.result={status,t,cause,attribution};
    effects.push({id:identity(inning,type,entity.id,'end'),type,entity:entity.id,status,t,cause,attribution});
    if(type==='sub'){
      if(held!==entity.id)throw new Error('slot invariant');
      held=null;
    }
  };
  const activeSub=()=>held===null?null:sub.get(held);
  const currentMain=()=>[...main.values()].find(m=>m.phase==='active');
  const tickSet=new Set([start,terminal,...valid.map(e=>e.t)]);
  for(const m of plan){if(m.start<terminal)tickSet.add(m.start);if(m.deadline<terminal)tickSet.add(m.deadline);}
  const schedule=(n)=>{tick(n);if(n<terminal)tickSet.add(n);};
  const expiry=(x)=>x.phase==='active'?'failed':x.phase==='presented'?'offer-expired':'invalid';
  const parentEnds=new Set(['achieved','failed','expired','interrupted','invalid']);
  while(tickSet.size){
    const t=Math.min(...tickSet);tickSet.delete(t);
    const batch=valid.filter(e=>e.t===t), used=new Set();
    const finishMain=(m,status,cause)=>end(m,'main',status,t,cause);
    if(t===terminal){
      for(const m of main.values())if(m.phase==='active')finishMain(m,terminalReason('active',m.deadline,t,reason),'inning-terminal');
      const x=activeSub();
      if(x){
        const status=terminalReason(x.phase,x.deadline,t,reason);
        const attribution=reason==='cap'&&x.phase==='generating'&&x.deadline===t?'non-player':'undetermined';
        end(x,'sub',status,t,'inning-terminal',attribution);
      }
      break;
    }
    // First settle previous main at natural deadline (half-open) or verified achievement.
    const old=currentMain();
    if(old){
      if(old.deadline===t)finishMain(old,'failed','natural-deadline');
      else {
        const claim=batch.find(e=>e.kind==='main-achieve'&&e.target===old.id);
        if(claim){used.add(claim.seq);finishMain(old,'achieved','verified-achievement');}
      }
    }
    // Dependency applies only to an explicit parent generation and configured reasons.
    // Candidate: own natural deadline before dependency, dependency before sub achievement.
    let x=activeSub();
    if(x){
      if(x.deadline===t)end(x,'sub',expiry(x),t,'natural-deadline',x.phase==='generating'?'non-player':'undetermined');
      else if(x.parent!==null){
        const p=main.get(x.parent);
        if(p?.phase==='ended'&&x.onParentEnd.includes(p.result.status))
          end(x,'sub','expired',t,'parent-end');
      }
    }
    // D007: previous main ended before issuing next. Newly issued main cannot be acted on in same tick.
    for(const m of main.values())if(m.phase==='scheduled'&&m.start===t)m.phase='active';
    // Authenticated external/system interrupts precede player operations.
    // Authorization is an input contract, not checked here. Resolve multiple
    // eligible interrupts by receipt seq; never interrupt a newly created slot.
    x=activeSub();
    for(const e of batch){
      if(e.kind!=='sub-interrupt')continue;
      used.add(e.seq);
      if(x&&e.target===x.id&&x.phaseTick<t){
        end(x,'sub','interrupted',t,e.cause??'external',e.attribution);
        x=null;
      } else note(e,'sub-not-eligible');
    }
    x=activeSub();
    if(x?.phase==='active'&&x.phaseTick<t&&
      batch.some(e=>e.target===x.id&&e.kind==='sub-achieve')&&
      batch.some(e=>e.target===x.id&&e.kind==='abandon')){
      for(const e of batch)if(e.target===x.id&&['sub-achieve','abandon'].includes(e.kind))used.add(e.seq);
      end(x,'sub','unresolved',t,'same-tick-achieve-abandon');
    }
    // Authenticated operation receipt seq is the tie-breaker for accept/reject, not input array order.
    for(const e of batch){
      if(used.has(e.seq))continue;
      if(e.kind==='main-achieve'){note(e,'main-not-eligible');continue;}
      x=activeSub();
      if(e.kind==='request'){
        if(x||sub.has(e.target)||main.has(e.target)||e.deadline===null||e.deadline<=t||
          e.onParentEnd.some(k=>!parentEnds.has(k))||
          (e.parent===null&&e.onParentEnd.length)||
          (e.parent!==null&&(main.get(e.parent)?.phase!=='active'||main.get(e.parent).start>=t))){
          note(e,'request-ineligible');continue;
        }
        const s={id:e.target,parent:e.parent,onParentEnd:e.onParentEnd,phase:'generating',phaseTick:t,deadline:e.deadline};
        sub.set(s.id,s);held=s.id;schedule(s.deadline);continue;
      }
      if(!x||x.id!==e.target||x.phaseTick>=t){note(e,'sub-not-eligible');continue;}
      if(e.kind==='generation-failed'&&x.phase==='generating'){
        end(x,'sub','invalid',t,e.cause??'generation-failed','non-player');continue;
      }
      if(e.kind==='offer'&&x.phase==='generating'&&e.deadline!==null&&e.deadline>t&&e.challengeLength>0){
        x.phase='presented';x.phaseTick=t;x.deadline=e.deadline;x.challengeLength=e.challengeLength;schedule(x.deadline);continue;
      }
      if(e.kind==='reject'&&x.phase==='presented'){end(x,'sub','rejected',t,'explicit-reject');continue;}
      if(e.kind==='accept'&&x.phase==='presented'){
        x.phase='active';x.phaseTick=t;x.deadline=tick(t+x.challengeLength);schedule(x.deadline);continue;
      }
      if(e.kind==='abandon'&&x.phase==='active'){end(x,'sub','abandoned',t,'explicit-abandon');continue;}
      if(e.kind==='sub-achieve'&&x.phase==='active'){end(x,'sub','achieved',t,'verified-achievement');continue;}
      note(e,'operation-ineligible');
    }
  }
  return {inning,terminal,reason,main:[...main.values()].map(m=>m.phase==='scheduled'?{...m,phase:'not-issued'}:m),
    sub:[...sub.values()],held,effects,audit};
}
// Append-only synthetic ledger. Pure value, not a database transaction or dispatcher.
// A correction never emits gameplay effects or changes the original settlement.
export function emptyLedger(){return {settlements:[],corrections:[],effects:[]};}
export function settle(ledger,{match,inning,revision,result,effects}){
  str(match);str(inning);str(revision);
  if(!result||!['normal','exception'].includes(result.kind))throw new RangeError('not final');
  if(!Array.isArray(effects))throw new TypeError('effects');
  const key=identity(match,inning);
  const payload=clone({revision,result,effects:effects.map(e=>({id:str(e.id),payload:e.payload}))
    .sort((a,b)=>cmp(a.id,b.id))});
  if(new Set(payload.effects.map(e=>e.id)).size!==payload.effects.length)throw new RangeError('duplicate effect id');
  const existing=ledger.settlements.find(s=>s.key===key);
  if(existing){
    if(canonical(existing.payload)!==canonical(payload))throw new RangeError('settlement conflict; correction required');
    return {ledger:clone(ledger),emitted:[]};
  }
  const emitted=payload.effects.map(e=>({key:identity(match,inning,e.id),payload:e.payload}));
  if(emitted.some(e=>ledger.effects.some(p=>p.key===e.key)))throw new RangeError('effect conflict');
  return {ledger:clone({settlements:[...ledger.settlements,{key,payload}],corrections:ledger.corrections,
    effects:[...ledger.effects,...emitted]}),emitted:clone(emitted)};
}
export function correct(ledger,{match,inning,id,priorRevision,reason,evidenceRef,proposedResult}){
  const key=identity(str(match),str(inning)), correctionKey=identity(key,str(id));
  const original=ledger.settlements.find(s=>s.key===key);
  if(!original||original.payload.revision!==priorRevision)throw new RangeError('unknown original revision');
  const entry=clone({key:correctionKey,settlement:key,priorRevision,reason:str(reason),
    evidenceRef:str(evidenceRef),proposedResult,status:'review-required'});
  const previous=ledger.corrections.find(e=>e.key===correctionKey);
  if(previous){
    if(canonical(previous)!==canonical(entry))throw new RangeError('correction conflict');
    return {ledger:clone(ledger),emitted:[]};
  }
  return {ledger:clone({...ledger,corrections:[...ledger.corrections,entry]}),emitted:[]};
}
// D011: explicit PUBLIC inputs only; no private lifecycle/ledger or private error path.
// Fixed release slots, no per-secret-event emissions. Safety signal is public by explicit policy.
export function publicFrame({inning,releaseTick,publicMain,publicPhase,safetyStop}){
  str(inning);tick(releaseTick);
  if(!['prepare','active','stopped','ended'].includes(publicPhase)||typeof safetyStop!=='boolean')throw new RangeError('public input');
  const main=publicMain===null?null:{id:str(publicMain.id),kind:str(publicMain.kind),
    condition:str(publicMain.condition),deadline:tick(publicMain.deadline)};
  return {inning,releaseTick,main,phase:publicPhase,safetyStop};
}
