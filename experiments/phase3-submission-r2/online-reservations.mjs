// Synthetic trusted online lifecycle comparison; no production commands or authoritative budget changes.
function classify(g, outcome, mode){
  if(!["strict","ordinary"].includes(mode))throw Error("mode");
  const {status,attribution}=outcome;
  if(!["achieved","rejected","offer-expired","abandoned","failed","expired","invalid","interrupted"].includes(status)||!["player","non-player","undetermined"].includes(attribution))throw Error("classification");
  if(!g.offered)return "no-offer";
  if(attribution==="non-player")return ["invalid","interrupted"].includes(status)?"release":"hold";
  if(status==="expired")return "hold";
  if(["invalid","interrupted"].includes(status))return "hold";
  // Compare only ordinary outcome-based accounting versus attribution-required accounting.
  return attribution==="player"||mode==="ordinary"?"consume":"hold";
}

function replay(events, cfg){
  if(!["strict","ordinary"].includes(cfg.mode)||!["block","capacity"].includes(cfg.admission)||!Number.isSafeInteger(cfg.limit)||cfg.limit<1)throw Error("configuration");
  const rows=new Map(), log=[], seen=new Map(), replies=[];
  let slot=null, frozen=false, lastT=-1,lastSeq=-1;
  const usage=()=>[...rows.values()].filter(g=>["reserved","hold","consume"].includes(g.account)).length;
  const change=(g,to,e)=>{const from=g.account;g.account=to;log.push({id:e.id,gen:e.gen,from,to,t:e.t,seq:e.seq});};
  for(const e of events){
    if(!Number.isSafeInteger(e.t)||!Number.isSafeInteger(e.seq)||e.t<0||e.seq<0)throw Error("clock");
    // Retransmission is a duplicate of a trusted receipt, not a new command.
    const signature=JSON.stringify([e.t,e.seq,e.type,e.gen,e.status,e.attribution,e.expected,e.approved]);
    if(seen.has(e.id)){replies.push(seen.get(e.id)===signature?"duplicate":"conflict");continue;}
    if(e.t<lastT||e.seq<=lastSeq)throw Error("clock order");
    lastT=e.t;lastSeq=e.seq;seen.set(e.id,signature);
    const g=rows.get(e.gen);
    let reply="ineligible";
    if(e.type==="safety"){
      frozen=true;
      if(slot!==null){
        const a=rows.get(slot);
        a.phase="ended";a.outcome={status:"interrupted",attribution:"undetermined"};
        // Still holds the provisional reservation; no confirmed debit.
        change(a,"hold",{...e,gen:slot});slot=null;
      }
      reply="stopped";
    }else if(e.type==="request"){
      const holds=[...rows.values()].some(g=>g.account==="hold");
      if(!frozen&&slot===null&&!g&&usage()<cfg.limit&&!(cfg.admission==="block"&&holds)){
        rows.set(e.gen,{phase:"generating",offered:false,account:"reserved",outcome:null,version:0});
        slot=e.gen;log.push({id:e.id,gen:e.gen,from:null,to:"reserved",t:e.t,seq:e.seq});reply="accepted";
      }else reply="blocked";
    }else if(e.type==="offer"&&!frozen&&g?.phase==="generating"&&slot===e.gen){
      g.offered=true;g.phase="offered";reply="offered";
    }else if(e.type==="accept"&&!frozen&&g?.phase==="offered"&&slot===e.gen){
      g.phase="active";reply="active";
    }else if(e.type==="local-end"&&slot===e.gen&&g){
      // Locally trusted lifecycle end frees the slot, not necessarily the account.
      g.phase="ended";g.outcome={status:e.status,attribution:e.attribution};slot=null;
      change(g,"hold",e);reply="ended";
    }else if(e.type==="settle"&&g?.phase==="ended"&&g.version===0){
      const out={status:e.status,attribution:e.attribution};
      const d=classify(g,out,cfg.mode);
      g.outcome=out;g.version=1;change(g,d,e);reply="settled";
    }else if(e.type==="correction"&&g?.version>0&&e.approved===true&&e.expected===g.version){
      // Research fixture for an independently authorized correction.
      const out={status:e.status,attribution:e.attribution},d=classify(g,out,cfg.mode);
      const newUsage=usage()-Number(["reserved","hold","consume"].includes(g.account))+Number(["reserved","hold","consume"].includes(d));
      if(newUsage>cfg.limit){reply="correction-over-budget";}else{
        g.version++;g.outcome=out;change(g,d,e);reply="corrected";
      }
    }
    if(usage()>cfg.limit||[...rows.values()].filter(x=>x.phase!=="ended").length>1)throw Error("invariant");
    replies.push(reply);
  }
  const counts=Object.fromEntries(["reserved","hold","consume","release","no-offer"].map(a=>[a,[...rows.values()].filter(g=>g.account===a).length]));
  if(Object.values(counts).reduce((a,b)=>a+b,0)!==rows.size)throw Error("conservation");
  return {counts,usage:usage(),slot,frozen,rows:[...rows.entries()],log,replies};
}

function checks(){
 const base={limit:2,mode:"strict",admission:"capacity"};
 let seq=0;
 const e=(t,type,gen,extra={})=>({id:`e${++seq}`,seq,t,type,gen,...extra});
 const normal={status:"rejected",attribution:"undetermined"},interrupted={status:"interrupted",attribution:"non-player"};
 const prefix=(g,t=0)=>[e(t,"request",g),e(t+1,"offer",g)];
 const ending=(g,t,out=normal)=>[e(t,"local-end",g,out),e(t+1,"settle",g,out)];
 const results=[];
 const check=(name,f)=>{if(!f())throw Error(name);results.push(name);};
 check("reservation-before-offer",()=>replay([e(0,"request","a")],base).counts.reserved===1);
 check("generation-no-offer",()=>{const x=replay([e(0,"request","a"),...ending("a",1,{status:"invalid",attribution:"non-player"})],base);return x.usage===0&&x.counts["no-offer"]===1;});
 check("strict-hold",()=>replay([...prefix("a"),...ending("a",2)],base).counts.hold===1);
 check("ordinary-consume",()=>replay([...prefix("a"),...ending("a",2)],{...base,mode:"ordinary"}).counts.consume===1);
 check("nonplayer-ordinary-hold",()=>replay([...prefix("a"),...ending("a",2,{status:"rejected",attribution:"non-player"})],{...base,mode:"ordinary"}).counts.hold===1);
 check("nonplayer-interrupt-release",()=>replay([...prefix("a"),...ending("a",2,interrupted)],base).counts.release===1);
 check("unknown-expiry-hold",()=>replay([...prefix("a"),...ending("a",2,{status:"expired",attribution:"undetermined"})],{...base,mode:"ordinary"}).counts.hold===1);
 check("nonplayer-expiry-hold",()=>replay([...prefix("a"),...ending("a",2,{status:"expired",attribution:"non-player"})],base).counts.hold===1);
 for(const admission of ["block","capacity"])for(const limit of [1,2]){
  check(`admission-${admission}-${limit}`,()=>{const x=replay([...prefix("a"),e(2,"local-end","a",normal),e(3,"request","b")],{...base,admission,limit});return x.replies.at(-1)===(admission==="capacity"&&limit===2?"accepted":"blocked");});
 }
 check("same-tick-high-seq",()=>{const x=replay([...prefix("a"),e(2,"local-end","a",interrupted),e(2,"settle","a",interrupted),e(2,"request","b")],{...base,limit:1});return x.slot==="b"&&x.counts.release===1;});
 check("same-tick-before-release",()=>{const x=replay([...prefix("a"),e(2,"request","b"),e(2,"local-end","a",interrupted),e(2,"settle","a",interrupted)],base);return x.replies[2]==="blocked"&&x.slot===null;});
 check("safety-even-at-capacity",()=>{const x=replay([...prefix("a"),e(2,"safety",null),e(3,"request","b")],{...base,limit:1});return x.frozen&&x.slot===null&&x.counts.hold===1&&x.replies.at(-1)==="blocked";});
 check("settlement-retry",()=>{const a=[...prefix("a"),...ending("a",2,interrupted)],last=a.at(-1);const x=replay([...a,last,{...last,status:"failed"}],base);return x.counts.release===1&&x.replies.slice(-2).join(",")==="duplicate,conflict";});
 check("approved-correction-releases",()=>{const a=[...prefix("a"),...ending("a",2,{status:"rejected",attribution:"player"})];const x=replay([...a,e(4,"correction","a",{...interrupted,approved:true,expected:1}),e(5,"request","b")],{...base,limit:1});return x.slot==="b"&&x.log.some(z=>z.from==="consume"&&z.to==="release")&&x.rows[0][1].version===2;});
 check("unapproved-correction",()=>{const x=replay([...prefix("a"),...ending("a",2,{status:"rejected",attribution:"player"}),e(4,"correction","a",{...interrupted,approved:false,expected:1})],base);return x.counts.consume===1&&x.rows[0][1].version===1;});
 check("correction-over-budget",()=>{const x=replay([...prefix("a"),...ending("a",2,interrupted),e(4,"request","b"),e(5,"correction","a",{status:"rejected",attribution:"player",approved:true,expected:1})],{...base,limit:1});return x.replies.at(-1)==="correction-over-budget"&&x.slot==="b"&&x.rows[0][1].version===1;});
 check("stale-correction",()=>{const x=replay([...prefix("a"),...ending("a",2,interrupted),e(4,"correction","a",{...interrupted,approved:true,expected:0})],base);return x.replies.at(-1)==="ineligible"&&x.rows[0][1].version===1;});
 return results;
}

function grid(){
 // Local end t=2; settlement may resolve before or after attempted re-request t=3.
 const rows=[];
 for(const limit of [1,2])for(const mode of ["strict","ordinary"])for(const admission of ["block","capacity"])for(const lag of [0,1,2])for(const outcome of [{status:"rejected",attribution:"undetermined"},{status:"interrupted",attribution:"non-player"}]){
  const raw=[{t:0,type:"request",gen:"a"},{t:1,type:"offer",gen:"a"},{t:2,type:"local-end",gen:"a",...outcome},{t:2+lag,type:"settle",gen:"a",...outcome},{t:3,type:"request",gen:"b"}].sort((a,b)=>a.t-b.t);
  const events=raw.map((e,i)=>({...e,id:`e${i}`,seq:i}));
  const x=replay(events,{limit,mode,admission});
  rows.push({limit,mode,admission,lag,outcome:outcome.status,accepted:x.rows.some(([id])=>id==="b")});
 }
 return rows;
}

console.log(JSON.stringify({checks:checks(),grid:grid()},null,2));
