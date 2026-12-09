// Independent-sub synchronous research fixture. Not live authorization.
// Only the scheduler invokes this with classified evidence on the current tick.
const tick=x=>Number.isSafeInteger(x)&&x>=0;
const id=x=>typeof x==='string'&&x.length>0;
export function initialSub({inning,runner,waitSeconds}){
  if(!id(inning)||!id(runner)||!tick(waitSeconds))throw new TypeError('sub scope');
  return {inning,runner,waitSeconds,now:0,slot:null,offers:[],used:[],rows:[]};
}
export function subStep(previous,{at,command=null,position=null,feasible=false,blocked=false,cap=12}){
  if(!tick(at)||at<previous.now||!tick(cap)||at>=cap)throw new RangeError('sub clock');
  const s=structuredClone(previous);s.now=at;
  if(s.slot&&s.slot.deadline<=at)s.slot=null;
  const waitUntil=Math.max(0,...s.offers.filter(o=>!o.waived).map(o=>o.until));
  if(command===null)return {state:s,accepted:false,reason:'no-command'};
  const reject=reason=>({state:s,accepted:false,reason});
  if(blocked)return reject('continuity-unconfirmed');
  if(!id(command.generation)||!['request','offer','generation-failed','accept','reject','abandon','sub-achieve','sub-interrupt'].includes(command.kind))return reject('unsupported');
  const {kind,generation,actor}=command;
  const system=['offer','generation-failed','sub-interrupt'].includes(kind);
  if(actor!==(system?'S':s.runner))return reject('actor');
  const extra={};
  if(kind==='request'){
    if(s.slot)return reject('slot-occupied');
    if(at<waitUntil)return reject('wait');
    if(s.used.includes(generation))return reject('generation-used');
    // One fixed independent candidate, first attempt must fit the cap.
    // Feasibility is the synthetic scheduler's explicit classification.
    if(feasible!==true||at+4>=cap)return reject('fixture-infeasible');
    s.used.push(generation);
    s.slot={generation,phase:'generating',phaseAt:at,deadline:at+2};
    extra.deadline=s.slot.deadline;
  }else{
    const x=s.slot;
    if(!x||x.generation!==generation||x.phaseAt>=at)return reject('slot-phase');
    if(kind==='offer'&&x.phase==='generating'){
      const until=at+s.waitSeconds;
      if(!tick(until))throw new RangeError('wait overflow');
      x.phase='presented';x.phaseAt=at;x.deadline=at+2;
      extra.deadline=x.deadline;extra.challengeLength=3;
      s.offers.push({generation,offeredAt:at,until,waived:false});
    }else if(kind==='accept'&&x.phase==='presented'){
      x.phase='active';x.phaseAt=at;x.deadline=at+3;
    }else if(kind==='reject'&&x.phase==='presented'||kind==='abandon'&&x.phase==='active'||
      kind==='generation-failed'&&x.phase==='generating'){
      s.slot=null;
    }else if(kind==='sub-achieve'&&x.phase==='active'){
      if(command.verified!==true||!['station','waiting','transfer'].includes(position?.mode))return reject('unverified-visit');
      s.slot=null;
    }else if(kind==='sub-interrupt'){
      if(!['player','non-player','undetermined'].includes(command.attribution))return reject('attribution');
      extra.attribution=command.attribution;extra.cause='synthetic-interruption';
      if(command.attribution==='non-player'){
        const offer=s.offers.find(o=>o.generation===generation);
        if(offer)offer.waived=true;
      }
      s.slot=null;
    }else return reject('slot-phase');
  }
  // Synchronous classified fixture: event, receipt and verification coincide.
  const seq=s.rows.length+1;
  s.rows.push({gate:true,inning:s.inning,id:'sub-'+seq,seq,tick:at,receipt:at,
    verdict:'verified',resolvedAt:at,kind,target:generation,actor,...extra});
  return {state:s,accepted:true,reason:'accepted'};
}
