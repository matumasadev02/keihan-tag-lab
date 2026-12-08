// Synthetic accounting-only comparison; not a production correction or authorization service.
function model(cfg, events){
  if(!["reject","queue","debt"].includes(cfg.policy)||!Number.isSafeInteger(cfg.limit)||cfg.limit<1)throw Error("config");
  const generations=new Map(), receipts=new Map(), corrections=new Map(), history=[], responses=[];
  let active=null,frozen=false;
  const charged=x=>["reserved","hold","consume"].includes(x);
  const usage=()=>[...generations.values()].filter(g=>charged(g.account)).length;
  const debt=()=>Math.max(0,usage()-cfg.limit);
  const change=(g,to,id)=>{history.push({id,gen:g.id,from:g.account,to,version:g.version});g.account=to;};
  function apply(c){
    const g=generations.get(c.gen);
    if(!g||g.version!==c.expected||g.phase!=="ended"){c.state="stale";return;}
    const next=usage()-Number(charged(g.account))+Number(charged(c.to));
    // Permit non-increasing corrections even when there is already debt.
    if(next>cfg.limit&&next>usage()&&cfg.policy!=="debt"){c.state=cfg.policy==="queue"?"pending":"rejected";return;}
    g.version++;change(g,c.to,c.cid);c.state="applied";
  }
  function drain(){
    // FIFO among pending corrections. Stop at the first still blocked item.
    for(const c of corrections.values()){
      if(c.state!=="pending")continue;
      apply(c);if(c.state==="pending")break;
    }
  }
  for(const e of events){
    const sig=JSON.stringify([e.type,e.gen,e.account,e.cid,e.expected,e.to,e.approved]);
    if(receipts.has(e.id)){responses.push(receipts.get(e.id)===sig?"receipt-retry":"receipt-conflict");continue;}
    receipts.set(e.id,sig);
    let result="ineligible";
    if(e.type==="request"){
      if(!frozen&&active===null&&!generations.has(e.gen)&&usage()<cfg.limit&&![...corrections.values()].some(c=>c.state==="pending")){
        generations.set(e.gen,{id:e.gen,phase:"active",account:"reserved",version:0});active=e.gen;result="accepted";
      }else result="blocked";
    }else if(e.type==="settle"&&(active===e.gen||generations.get(e.gen)?.phase==="safety-unsettled")){
      if(!["hold","consume","release","no-offer"].includes(e.account))throw Error("account");
      const g=generations.get(e.gen);g.phase="ended";g.version=1;change(g,e.account,e.id);if(active===e.gen)active=null;result="settled";
      if(cfg.policy==="queue")drain();
    }else if(e.type==="safety"){
      frozen=true;
      if(active!==null){const g=generations.get(active);g.phase="safety-unsettled";change(g,"hold",e.id);active=null;}
      result="stopped";
    }else if(e.type==="correction"&&e.approved===true){
      if(typeof e.cid!=="string"||!e.cid||!["hold","consume","release","no-offer"].includes(e.to)||!Number.isSafeInteger(e.expected))throw Error("correction");
      const cSig=JSON.stringify([e.gen,e.expected,e.to]);
      if(corrections.has(e.cid)){result=corrections.get(e.cid).signature===cSig?"correction-retry":"correction-conflict";}
      else{
        const c={cid:e.cid,gen:e.gen,expected:e.expected,to:e.to,signature:cSig,state:"received"};
        corrections.set(e.cid,c);
        const g=generations.get(e.gen);
        // A no-offer record cannot be turned into a presented one by an accounting-only correction.
        if(!g)c.state="missing-generation";
        else if(g.phase!=="ended")c.state="not-settled";
        else if(g.version!==c.expected)c.state="stale";
        else if((g.account==="no-offer")!==(e.to==="no-offer"))c.state="presentation-review";
        else if(cfg.policy==="queue"&&[...corrections.values()].some(p=>p!==c&&p.state==="pending")){
          // Positive changes join FIFO; non-increasing changes may release capacity for queued items.
          const delta=g?Number(charged(e.to))-Number(charged(g.account)):0;
          if(delta>0)c.state="pending";else apply(c);
        }else apply(c);
        if(cfg.policy==="queue")drain();
        result=c.state;
      }
    }else if(e.type==="reevaluate"&&cfg.policy==="queue"){drain();result="reevaluated";}
    if(cfg.policy!=="debt"&&debt()>0)throw Error("limit");
    if([...generations.values()].filter(g=>g.phase==="active").length!==Number(active!==null))throw Error("slot");
    responses.push(result);
  }
  return {usage:usage(),debt:debt(),active,frozen,generations:[...generations.values()],corrections:[...corrections.values()],history,responses};
}

function checks(){
  const cases=[];let seq=0;
  const e=(type,gen,extra={})=>({id:`r${++seq}`,type,gen,...extra});
  const req=g=>e("request",g), end=(g,account)=>e("settle",g,{account});
  const corr=(g,cid,to,expected=1,approved=true)=>e("correction",g,{cid,to,expected,approved});
  const initial=()=>[req("a"),end("a","release"),req("b")];
  const run=(policy,events,limit=1)=>model({policy,limit},events);
  const check=(name,f)=>{if(!f())throw Error(name);cases.push(name);};
  check("reject-baseline",()=>{const x=run("reject",[...initial(),corr("a","c","consume"),end("b","release")]);return x.corrections[0].state==="rejected"&&x.usage===0;});
  check("queue-pending",()=>{const x=run("queue",[...initial(),corr("a","c","consume")]);return x.corrections[0].state==="pending"&&x.active==="b"&&x.debt===0;});
  check("queue-auto-apply",()=>{const x=run("queue",[...initial(),corr("a","c","consume"),end("b","release")]);return x.corrections[0].state==="applied"&&x.usage===1&&x.generations[0].version===2;});
  check("queue-stays-full",()=>{const x=run("queue",[...initial(),corr("a","c","consume"),end("b","consume"),req("d")]);return x.corrections[0].state==="pending"&&x.responses.at(-1)==="blocked";});
  check("queue-release-by-other-correction",()=>{const x=run("queue",[...initial(),corr("a","c","consume"),end("b","consume"),corr("b","d","release")]);return x.corrections.every(c=>c.state==="applied")&&x.usage===1;});
  check("debt-immediate",()=>{const x=run("debt",[...initial(),corr("a","c","consume")]);return x.debt===1&&x.active==="b"&&x.corrections[0].state==="applied";});
  check("debt-cleared",()=>{const x=run("debt",[...initial(),corr("a","c","consume"),end("b","release")]);return x.debt===0&&x.usage===1;});
  check("debt-persists",()=>{const x=run("debt",[...initial(),corr("a","c","consume"),end("b","consume"),req("d")]);return x.debt===1&&x.responses.at(-1)==="blocked";});
  check("receipt-retry",()=>{const c=corr("a","c","consume");const x=run("queue",[...initial(),c,c,end("b","release"),c]);return x.corrections.length===1&&x.responses.at(-1)==="receipt-retry"&&x.history.filter(h=>h.id==="c").length===1;});
  check("logical-retry-new-receipt",()=>{const x=run("queue",[...initial(),corr("a","c","consume"),corr("a","c","consume"),end("b","release")]);return x.responses[4]==="correction-retry"&&x.corrections.length===1;});
  check("logical-conflict",()=>{const x=run("queue",[...initial(),corr("a","c","consume"),corr("a","c","hold")]);return x.responses.at(-1)==="correction-conflict";});
  check("stale-version",()=>{const x=run("queue",[...initial(),corr("a","c","consume"),corr("a","d","release"),end("b","release")]);return x.corrections[0].state==="stale"&&x.corrections[1].state==="applied";});
  check("unapproved",()=>{const x=run("queue",[...initial(),corr("a","c","consume",1,false)]);return x.corrections.length===0&&x.responses.at(-1)==="ineligible";});
  check("no-offer-version",()=>{const x=run("queue",[req("a"),end("a","no-offer"),corr("a","c","no-offer")]);return x.generations[0].version===2&&x.usage===0;});
  check("no-offer-presentation-review",()=>{const x=run("queue",[req("a"),end("a","no-offer"),corr("a","c","consume")]);return x.corrections[0].state==="presentation-review"&&x.usage===0;});
  check("safety-accounting",()=>{const x=run("queue",[...initial(),corr("a","c","consume"),e("safety"),end("b","release"),req("d")]);return x.frozen&&x.active===null&&x.corrections.every(c=>c.state==="applied")&&x.responses.at(-1)==="blocked";});
  check("safe-after-overflow",()=>{const x=run("debt",[...initial(),corr("a","c","consume"),e("safety")]);return x.frozen&&x.active===null&&x.debt===1;});
  check("stale-before-queue",()=>{const x=run("queue",[...initial(),corr("a","c","consume"),corr("a","old","consume",0)]);return x.corrections[0].state==="pending"&&x.corrections[1].state==="stale";});
  check("unsettled-before-queue",()=>{const x=run("queue",[...initial(),corr("a","c","consume"),corr("b","early","consume",0),corr("missing","absent","consume")]);return x.corrections[1].state==="not-settled"&&x.corrections[2].state==="missing-generation";});
  check("safety-not-settled",()=>{const x=run("queue",[...initial(),e("safety"),corr("b","early","release",1)]);return x.generations[1].version===0&&x.generations[1].phase==="safety-unsettled"&&x.corrections[0].state==="not-settled";});
  check("safety-settle-then-correct",()=>{const x=run("queue",[req("a"),e("safety"),end("a","consume"),corr("a","c","release"),req("b")]);return x.frozen&&x.generations[0].version===2&&x.usage===0&&x.responses.at(-1)==="blocked";});
  return cases;
}

function grid(){
 const rows=[];
 for(const limit of [1,2,3])for(const used of [0,1,2,3])for(const endB of ["release","consume"])for(const policy of ["reject","queue","debt"]){
  if(used>=limit)continue;
  let id=0;const ev=(type,gen,extra={})=>({id:`e${++id}`,type,gen,...extra});
  const raw=[ev("request","a"),ev("settle","a",{account:"release"})];
  for(let i=0;i<used;i++){raw.push(ev("request",`p${i}`),ev("settle",`p${i}`,{account:"consume"}));}
  raw.push(ev("request","b"),ev("correction","a",{cid:"c",expected:1,to:"consume",approved:true}));
  const before=model({policy,limit},raw);
  raw.push(ev("settle","b",{account:endB}),ev("request","d"));
  const after=model({policy,limit},raw);
  rows.push({limit,used,endB,policy,initial:before.corrections[0].state,final:after.corrections[0].state,peakDebt:before.debt,finalDebt:after.debt,acceptedNext:after.active==="d"});
 }
 return rows;
}

console.log(JSON.stringify({checks:checks(),grid:grid()},null,2));
