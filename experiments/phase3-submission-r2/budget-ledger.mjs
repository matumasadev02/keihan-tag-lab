// Research-only downstream budget projection. Not an adjudicator, authentication or transport layer.
function simulate(cfg, events) {
  // Input is pre-adjudicated, ordered synthetic events, not raw client evidence.
  const states=new Map(), seen=new Map(), audit=[], receipts=[], publicOutput=[];
  let inning=0, used=0, slot=null, cooldownUntil=0, stop=false;
  const count=()=>used+([...states.values()].filter(x=>x.reserved).length);
  let last=-1;
  for(const e of events){
    if(!Number.isInteger(e.t)||e.t<last)throw Error("unordered tick");
    last=e.t;
    const encoded=JSON.stringify([e.t,e.kind,e.gen??null,e.reason??null,e.cause??null,e.fault??null]);
    if(seen.has(e.id)){receipts.push(seen.get(e.id)===encoded?"duplicate":"conflict");continue;}
    seen.set(e.id,encoded);
    let result="rejected";
    const x=states.get(e.gen);
    if(e.kind==="safety"){
      // Physical safety is immediate and is not gated by budget, pending evidence or cooldown.
      stop=true;publicOutput.push({t:e.t,kind:"safety"});result="stopped";
      if(slot!==null){const active=states.get(slot);active.phase="pending";active.stopReason="safety";slot=null;}
    }else if(e.kind==="request"){
      if(!stop&&slot===null&&!x&&count()<cfg.budget&&e.t>=cooldownUntil&&![...states.values()].some(g=>g.phase==="pending")){
        states.set(e.gen,{inning,phase:"generating",reserved:false,request:e.t});slot=e.gen;result="accepted";
      }
    }else if(e.kind==="offer"&&x?.phase==="generating"&&slot===e.gen&&!stop){
      x.phase="offered";x.reserved=true;result="offered";
    }else if(e.kind==="accept"&&x?.phase==="offered"&&slot===e.gen&&!stop){
      x.phase="active";result="active";
    }else if(e.kind==="end"&&x&&["generating","offered","active"].includes(x.phase)&&slot===e.gen){
      x.phase="pending";slot=null;result="pending";
    }else if(e.kind==="final"&&x?.phase==="pending"){
      const reasons=["achieved","rejected","timedOut","abandoned","failed","expired","invalid","interrupted"];
      if(!reasons.includes(e.reason)||!["player","nonplayer","unknown"].includes(e.fault))throw Error("invalid final classification");
      // No charges are decided from an unresolved attribution in this comparison model.
      // Expiry with unknown attribution is a *sensitivity assumption*, not a normal settlement.
      if(e.fault==="unknown"){result="attribution-pending";}
      else {
        const exempt=e.fault==="nonplayer"&&["invalid","interrupted"].includes(e.reason);
        const consume=x.reserved&&!exempt&&(e.reason!=="expired"||cfg.expiry==="consume");
        if(consume){used++;cooldownUntil=Math.max(cooldownUntil,e.t+1+cfg.cooldown);}
        x.reserved=false;x.phase="final";x.reason=e.reason;x.cause=e.cause;x.fault=e.fault;x.charged=consume;result="final";
      }
    }else if(e.kind==="correction"&&x?.phase==="final"){
      audit.push({id:e.id,gen:e.gen,reason:e.reason});result="audit-only";
    }else if(e.kind==="rotate"&&!stop&&slot===null&&![...states.values()].some(g=>g.phase==="pending")){
      inning++;if(cfg.scope==="inning"){used=0;cooldownUntil=0;}result="rotated";
    }
    receipts.push(result);
    if(used<0||count()>cfg.budget||[...states.values()].filter(g=>["generating","offered","active"].includes(g.phase)).length>1)throw Error("invariant");
  }
  return {used,reserved:count()-used,slot,inning,cooldownUntil,stop,receipts,audit,publicOutput,states:[...states.entries()]};
}

function checks(){
  const cfg={budget:2,cooldown:2,scope:"match",expiry:"consume"};
  let id=0;const ev=(t,kind,gen,extra={})=>({id:String(++id),t,kind,gen,...extra});
  const offer=(g,t=0)=>[ev(t,"request",g),ev(t+1,"offer",g)];
  const active=(g,t=0)=>[...offer(g,t),ev(t+2,"accept",g)];
  const end=(g,t,reason,fault="player",cause="ordinary")=>[ev(t,"end",g),ev(t+1,"final",g,{reason,fault,cause})];
  const assert=(ok,label)=>{if(!ok)throw Error(label);};
  const cases=[];
  for(const [reason,prefix] of [["rejected",offer],["timedOut",offer],["abandoned",active],["failed",active],["achieved",active]]){
    const x=simulate(cfg,[...prefix("g"),...end("g",4,reason)]);
    assert(x.used===1&&x.states[0][1].reason===reason&&x.reserved===0,reason);cases.push(reason);
  }
  const invalid=simulate(cfg,[ev(0,"request","g"),...end("g",1,"invalid","nonplayer","generation")]);
  assert(invalid.used===0&&invalid.reserved===0,"invalid");cases.push("generation-invalid");
  const intr=simulate(cfg,[...active("g"),...end("g",3,"interrupted","nonplayer","outage"),ev(5,"request","h")]);
  assert(intr.used===0&&intr.slot==="h","interrupt");cases.push("nonplayer-interrupt");
  const prior=simulate(cfg,[...offer("g"),...end("g",2,"rejected"),ev(6,"request","h"),ev(7,"offer","h"),...end("h",8,"interrupted","nonplayer","outage")]);
  assert(prior.used===1&&prior.cooldownUntil===6,"prior charge");cases.push("prior-charge-preserved");
  const pending=simulate(cfg,[...active("g"),ev(3,"end","g"),ev(4,"request","h"),ev(5,"rotate",null),ev(6,"final","g",{reason:"expired",fault:"unknown",cause:"cap"})]);
  assert(pending.used===0&&pending.reserved===1&&pending.inning===0&&pending.receipts.at(-1)==="attribution-pending","pending");cases.push("pending-no-effect-no-rotation");
  const duplicate=ev(4,"final","g",{reason:"achieved",fault:"player",cause:"ordinary"});
  const retry=simulate(cfg,[...active("g"),ev(3,"end","g"),duplicate,duplicate,{...duplicate,reason:"failed"},ev(5,"correction","g",{reason:"failed"})]);
  assert(retry.used===1&&retry.receipts.slice(-3).join(",")==="duplicate,conflict,audit-only"&&retry.audit.length===1&&retry.states[0][1].reason==="achieved","replay");cases.push("replay-conflict-correction");
  for(const cause of ["parent","cap","capture"]){
    for(const expiry of ["consume","release"]){
      const x=simulate({...cfg,expiry},[...active("g"),...end("g",3,"expired","player",cause),ev(7,"rotate",null)]);
      assert(x.used===Number(expiry==="consume")&&x.inning===1&&x.states[0][1].cause===cause,cause+expiry);cases.push(cause+"-"+expiry);
    }
  }
  for(const scope of ["inning","match"]){
    const x=simulate({...cfg,scope},[...offer("g"),...end("g",2,"rejected"),ev(4,"rotate",null)]);
    assert(x.inning===1&&x.used===Number(scope==="match")&&x.cooldownUntil===(scope==="match"?6:0),scope);cases.push("role-"+scope);
  }
  const safe=simulate(cfg,[...active("g"),ev(3,"safety",null),ev(4,"final","g",{reason:"interrupted",fault:"unknown",cause:"safety"}),ev(5,"rotate",null)]);
  assert(safe.stop&&safe.slot===null&&safe.reserved===1&&safe.used===0&&safe.inning===0&&safe.publicOutput.length===1,"safety");cases.push("safety-before-attribution");
  const a=simulate(cfg,[...offer("g"),...end("g",2,"rejected")]);
  const b=simulate(cfg,[...active("g"),...end("g",4,"achieved")]);
  assert(JSON.stringify(a.publicOutput)===JSON.stringify(b.publicOutput),"projection");cases.push("toy-public-projection");
  return cases;
}

console.log(JSON.stringify(checks(), null, 2));
