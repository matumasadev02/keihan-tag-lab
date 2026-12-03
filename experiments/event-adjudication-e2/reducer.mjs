// Research only: finite, prevalidated synthetic log, no production side effects.
const integer = (n, name) => {
  if (!Number.isSafeInteger(n) || n < 0) throw new RangeError(name);
  return n;
};
const add = (...ns) => integer(ns.reduce((a,b)=>a+b,0), 'tick overflow');
const cmp = (a,b) => a < b ? -1 : a > b ? 1 : 0;
const gcd = (a,b) => { while(b) [a,b]=[b,a%b]; return a<0n?-a:a; };
function fraction(n,d) {
  if(d<=0n) throw new RangeError('denominator');
  const g=gcd(n,d);
  return {n:String(n/g),d:String(d/g)};
}
function plus(a,b) {
  return fraction(BigInt(a.n)*BigInt(b.d)+BigInt(b.n)*BigInt(a.d),BigInt(a.d)*BigInt(b.d));
}
export function baseScore(L,T) {
  integer(L,'L'); integer(T,'T');
  if (!T || L>T) throw new RangeError('normal duration');
  return {runner:fraction(BigInt(L),BigInt(T)),hunter:fraction(BigInt(T-L),BigInt(T))};
}
// K=1 normalization, same positive K for all innings. A/B alternate; only completed pairs.
export function comparePairs(pairs) {
  if(!Array.isArray(pairs)||!pairs.length) throw new RangeError('no completed pair');
  let a=fraction(0n,1n),b=a;
  for(const pair of pairs) {
    if(!Array.isArray(pair)||pair.length!==2) throw new RangeError('incomplete pair');
    const [x,y]=pair.map(i=>{
      if(!i||i.kind!=='normal') throw new RangeError('exception');
      return baseScore(i.L,i.T);
    });
    a=plus(a,plus(x.runner,y.hunter)); b=plus(b,plus(x.hunter,y.runner));
  }
  const den=BigInt(2)*BigInt(pairs.length);
  const A=fraction(BigInt(a.n),BigInt(a.d)*den),B=fraction(BigInt(b.n),BigInt(b.d)*den);
  return {A,B,winner:cmp(BigInt(A.n)*BigInt(B.d),BigInt(B.n)*BigInt(A.d))>0?'A':
    cmp(BigInt(A.n)*BigInt(B.d),BigInt(B.n)*BigInt(A.d))<0?'B':'draw'};
}
export function canReservePair({R,T,h0,W,V}) {
  for(const [k,n] of Object.entries({R,T,h0,W,V})) integer(n,k);
  if(!T) throw new RangeError('T');
  return BigInt(R)>=2n*(BigInt(T)+BigInt(h0)+BigInt(W)+BigInt(V));
}
export function remaining({now,hard,fixedReserve=0,buffer=0}) {
  for(const [k,n] of Object.entries({now,hard,fixedReserve,buffer})) integer(n,k);
  const r=BigInt(hard)-BigInt(now)-BigInt(fixedReserve)-BigInt(buffer);
  return Number(r>0n?r:0n);
}
// Input stop is an authenticated competition freeze record, not a player claim.
// Gate and verification are trusted external inputs; this code cannot authenticate evidence.
export function adjudicate(c, events) {
  const {s,T,W,V,now,closedThrough,hard,stop=null,inning, hunters,missions=[]}=c;
  for(const [k,n] of Object.entries({s,T,W,V,now,closedThrough,hard})) integer(n,k);
  if(!T||hard<s||closedThrough>now||!inning||!Array.isArray(hunters)||
     ![1,2].includes(hunters.length)||new Set(hunters).size!==hunters.length) throw new RangeError('config');
  const cap=add(s,T);
  if(stop) {
    integer(stop.tick,'stop');
    if(stop.tick<s||stop.tick>now||!['capture','safety','external'].includes(stop.kind)) throw new RangeError('stop');
  }
  const bound=Math.min(cap,hard,stop?.tick??cap);
  const closeAt=add(bound,W), settleAt=add(closeAt,V);
  const missionMap=new Map();
  for(const m of missions) {
    integer(m.start,'mission start'); integer(m.deadline,'mission deadline');
    if(!m.id||missionMap.has(m.id)||m.start<s||m.deadline<=m.start||!['main','sub'].includes(m.type)) throw new RangeError('mission');
    missionMap.set(m.id,m);
  }
  // Receipts and verdicts are a closed immutable snapshot. Inconsistent trusted log => reject input.
  const rows=[], audit=[];
  const note=(e,reason)=>audit.push({actor:String(e.actor??''),id:String(e.id??''),seq:e.seq??null,reason});
  const seqs=new Map();
  for(const e of events) {
    if(e.gate!==true) {note(e,'gate');continue;}
    if(typeof e.id!=='string'||!e.id||typeof e.actor!=='string'||!e.actor) throw new RangeError('identity');
    for(const [k,n] of Object.entries({tick:e.tick,latest:e.latest??e.tick,receipt:e.receipt,seq:e.seq})) integer(n,k);
    if(e.receipt>now|| (e.latest??e.tick)<e.tick || !['verified','invalid','pending'].includes(e.verdict)) throw new RangeError('record');
    if(e.verdict!=='pending') {
      integer(e.resolvedAt,'resolvedAt');
      if(e.resolvedAt<e.receipt||e.resolvedAt>now) throw new RangeError('resolution time');
    }
    const row={id:e.id,actor:e.actor,inning:e.inning,kind:e.kind,target:e.target??null,tick:e.tick,
      latest:e.latest??e.tick,receipt:e.receipt,seq:e.seq,verdict:e.verdict,resolvedAt:e.verdict==='pending'?null:e.resolvedAt};
    const serial=JSON.stringify(row);
    if(seqs.has(row.seq)) {
      if(seqs.get(row.seq)!==serial) throw new RangeError('conflicting trusted receipt seq');
      continue;
    }
    seqs.set(row.seq,serial); rows.push(row);
  }
  rows.sort((a,b)=>cmp(a.receipt,b.receipt)||cmp(a.seq,b.seq));
  const seen=new Map(), candidates=[];
  for(const e of rows) {
    if(e.inning!==inning) {note(e,'old-inning');continue;}
    const key=JSON.stringify([e.actor,e.id]);
    const payload=JSON.stringify([e.inning,e.kind,e.target,e.tick,e.latest]);
    if(seen.has(key)) {note(e,seen.get(key)===payload?'retry':'id-conflict');continue;}
    seen.set(key,payload);
    if(!['capture','achieve'].includes(e.kind) ||
      (e.kind==='capture'&&!hunters.includes(e.actor)) ||
      (e.kind==='achieve'&&!missionMap.has(e.target))) {note(e,'scope');continue;}
    // For intervals, intersect possible effective ticks with the receipt window;
    // never choose a point from the interval as a competitive timestamp.
    if(e.latest<s) {note(e,'before-start');continue;}
    if(e.tick>e.receipt) {note(e,'future');continue;}
    if(e.receipt>add(e.latest,W)) {note(e,'late');continue;}
    const lo=Math.max(e.tick,s,e.receipt-W), hi=Math.min(e.latest,e.receipt);
    if(lo>hi) {note(e,'outside-window');continue;}
    const m=missionMap.get(e.target);
    const first=Math.max(lo,e.kind==='achieve'?m.start:s);
    const last=Math.min(hi,e.kind==='achieve'?m.deadline-1:cap-1,
      e.kind==='achieve'?bound-1:bound);
    if(first>last) {note(e,'outside-competition');continue;}
    // Earliest admissible tick, not the raw interval start: lo+W >= receipt.
    // For exact admissible evidence lo === tick, so its deadline is unchanged.
    const resolutionDeadline=add(lo,W,V);
    if(e.verdict==='invalid'&&e.resolvedAt<=resolutionDeadline) {note(e,'invalid');continue;}
    // Only a verified exact time with a recorded timely resolution is positive evidence.
    const exact=e.tick===e.latest;
    const valid=exact&&e.verdict==='verified'&&e.resolvedAt<=resolutionDeadline;
    candidates.push({...e,first,last,valid});
  }
  audit.sort((a,b)=>cmp(JSON.stringify(a),JSON.stringify(b)));
  const pending=()=>({kind:'pending',closeAt,settleAt,audit});
  // Conservative bounded wait at the freeze/cap/hard boundary, not CPU arrival order.
  if(now<settleAt||closedThrough<closeAt) return pending();
  const captures=candidates.filter(e=>e.kind==='capture'&&e.valid);
  const earliest=captures.length?Math.min(...captures.map(e=>e.tick)):Infinity;
  const explicitException=(stop&&stop.tick===bound&&stop.kind!=='capture')||hard===bound;
  let terminal=Math.min(bound,earliest);
  let reason=earliest<bound?'capture':explicitException?'exception':
    earliest===bound&&bound<cap?'capture':
    bound===cap?'cap':'exception';
  // Exception at same tick outranks capture; prior verified capture remains intact.
  if(reason==='capture'&&terminal===bound&&explicitException) reason='exception';
  // A capture-induced freeze can still resolve as a capture at the freeze tick.
  // Safety/hard deadline and the half-open cap keep their higher same-tick priority.
  const captureAtTerminalCanMatter=reason==='capture'||
    (stop?.kind==='capture'&&stop.tick===terminal&&terminal===bound&&
      bound<cap&&!explicitException);
  // E2 only observes binary mission completion, not completion time or side effects.
  // An already proven completion makes another claim for that target redundant.
  const achievedTargets=new Set(candidates.filter(e=>e.kind==='achieve'&&e.valid&&
    e.tick<terminal).map(e=>e.target));
  const uncertain=candidates.filter(e=>!e.valid&&
    (e.kind==='capture'?e.first<terminal||(e.first===terminal&&captureAtTerminalCanMatter):
      e.first<terminal&&!achievedTargets.has(e.target)));
  // A possibly result-changing admissible claim remains unresolved, not a fabricated normal result.
  if(uncertain.length) reason='exception';
  const cause=uncertain.length?'unresolved-evidence':reason==='exception'?
    (hard===terminal?'hard-deadline':stop?.kind==='capture'?'invalid-freeze':stop?.kind??'boundary'):reason;
  const missionResults=[];
  for(const m of [...missionMap.values()].sort((a,b)=>cmp(a.id,b.id))) {
    if(m.start>=terminal) {missionResults.push({id:m.id,status:'not-issued'});continue;}
    const eligible=candidates.filter(e=>e.kind==='achieve'&&e.target===m.id&&e.valid&&e.tick<terminal);
    const doubtful=uncertain.some(e=>e.kind==='achieve'&&e.target===m.id);
    const status=doubtful?'unresolved':eligible.length?'achieved':
      m.deadline<terminal?'failed':
      reason==='exception'?'interrupted':
      reason==='cap'&&m.deadline===terminal?'failed':'expired';
    // No automatic blame, mission penalties, refunds or resource mutations.
    missionResults.push({id:m.id,status,attribution:'undetermined'});
  }
  if(reason==='exception') return {kind:'exception',cause,terminal,missionResults,audit};
  const L=terminal-s;
  return {kind:'normal',reason,terminal,L,T,score:hunters.length===1?baseScore(L,T):null,
    captureTeams:reason==='capture'?[...new Set(captures.filter(e=>e.tick===terminal).map(e=>e.actor))].sort():[],
    missionResults,audit};
}
