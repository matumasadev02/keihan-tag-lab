import * as api from '../../engine/adjudication/adjudicate.mjs';
// Read-only research projection, not an online admission or resource-effect engine.
function disposition(record, policy) {
  // This is a research classification, never an authoritative resource effect.
  if (!record.offered) return "no-offer";
  if (record.status==="expired") {
    if(record.attribution==="undetermined") return "hold";
    if(record.attribution==="non-player") return policy.nonplayerExpiry;
    if(record.attribution==="player") return policy.playerExpiry;
    throw Error("attribution");
  }
  if (["invalid","interrupted"].includes(record.status)&&record.attribution==="non-player") return "release";
  if (record.attribution==="undetermined") return "hold";
  if(record.attribution==="player"||record.attribution==="non-player") return "consume";
  throw Error("attribution");
}

function project(settlement, policy) {
  for(const k of ["nonplayerExpiry","playerExpiry"])if(!["consume","release","hold"].includes(policy[k]))throw Error("policy");
  if(settlement.kind!=="settled")return {kind:"blocked",records:[],consumed:0,released:0,held:0};
  const {ledger}=settlement;
  const records=[];
  const keys=new Set();
  for(const entry of ledger.settlements){
    if(entry.match!==policy.match)continue;
    const {result,effects}=entry.payload;
    if(result.kind!=="normal")throw Error("non-normal settlement");
    const correction=ledger.corrections.some(c=>c.key===entry.key);
    for(const sub of result.sub){
      const e=effects.filter(x=>x.payload.type==="sub"&&x.payload.entity===sub.id);
      if(e.length!==1)throw Error("end effect cardinality");
      const effect=e[0], p=effect.payload;
      if(keys.has(effect.id)||!ledger.appliedEffects.includes(effect.id))throw Error("ledger invariant");
      keys.add(effect.id);
      if(!["achieved","rejected","offer-expired","abandoned","failed","expired","invalid","interrupted"].includes(p.status)||!["player","non-player","undetermined"].includes(p.attribution))throw Error("unexpected D020 classification");
      for(const key of ["status","t","cause","attribution"])if(p[key]!==sub.result[key])throw Error("result/effect mismatch");
      const rec={key:effect.id,inning:entry.inning,gen:sub.id,status:p.status,at:p.t,cause:p.cause,attribution:p.attribution,offered:Object.hasOwn(sub,"challengeLength")};
      records.push({...rec,decision:correction?"correction-hold":disposition(rec,policy)});
    }
  }
  return {kind:"research-projection",records,consumed:records.filter(r=>r.decision==="consume").length,released:records.filter(r=>r.decision==="release").length,held:records.filter(r=>r.decision==="hold"||r.decision==="correction-hold").length};
}

function checks(api){
 const {settleWithBC,emptyLedger,correct}=api;
 const cfg={inning:"i1",s:0,T:100,W:10,V:5,now:115,closedThrough:110,hard:200,stop:null,runner:"R",hunters:["H"],systemActors:["S"],mainPlan:[{id:"m1",start:0,deadline:40}]};
 const ev=(seq,t,kind,target,actor="R",extra={})=>({gate:true,inning:"i1",id:`e${seq}`,seq,tick:t,receipt:t,verdict:"verified",resolvedAt:t,kind,target,actor,...extra});
 const request=(seq=1,t=1,target="g",extra={})=>ev(seq,t,"request",target,"R",{deadline:t+9,...extra});
 const offer=(deadline=8,challengeLength=50)=>ev(2,2,"offer","g","S",{deadline,challengeLength});
 const accept=()=>ev(3,3,"accept","g");
 const active=(challengeLength=50)=>[request(),offer(8,challengeLength),accept()];
 const pol={match:"m",nonplayerExpiry:"hold",playerExpiry:"consume"};
 const settle=(raw,config=cfg,ledger=emptyLedger())=>settleWithBC({match:"m",revision:"r1",config,raw,ledger});
 const assert=(ok,name)=>{if(!ok)throw Error(name);};
 const cases=[];
 const check=(name,fn)=>{fn();cases.push(name);};
 const rec=(x)=>project(x,pol).records[0];
 check("generation-invalid",()=>{const x=settle([request(),ev(2,2,"generation-failed","g","S")]);const a=rec(x);assert(a.status==="invalid"&&a.attribution==="non-player"&&a.decision==="no-offer","generation");});
 for(const [name,raw,status] of [
  ["reject",[request(),offer(),ev(3,3,"reject","g")],"rejected"],
  ["offer-expired",[request(),offer()],"offer-expired"],
  ["abandon",[...active(),ev(4,4,"abandon","g")],"abandoned"],
  ["achieve",[...active(),ev(4,4,"sub-achieve","g")],"achieved"],
  ["natural-failure",active(),"failed"],
  ["cap-before-deadline",active(150),"expired"],
  ["cap-at-deadline",active(97),"failed"],
  ["capture-before-deadline",[...active(150),ev(4,60,"capture",null,"H")],"expired"],
  ["parent-end",[request(1,1,"g",{parent:"m1",onParentEnd:["achieved"]}),offer(),accept(),ev(4,20,"main-achieve","m1")],"expired"]
 ])check(name,()=>{const a=rec(settle(raw));assert(a.status===status&&a.attribution==="undetermined"&&a.decision==="hold"&&a.offered,name);});
 for(const [name,seqReq,seqInt,t,expected] of [["low-seq",4,5,10,false],["high-seq",5,4,10,true],["next-tick",5,4,11,true]]){
  check(name,()=>{const interruption=ev(seqInt,10,"sub-interrupt","g","S",{cause:"safety",attribution:"non-player"});const next=request(seqReq,t,"h");const raw=[...active(),interruption,next];const x=settle(raw);const p=project(x,pol);assert(x.kind==="settled"&&p.records.some(z=>z.gen==="h")===expected&&p.records.find(z=>z.gen==="g").decision==="release",name);});
 }
 check("whole-game-safety",()=>{const x=settle(active(),{...cfg,stop:{kind:"safety",tick:10}});assert(x.kind==="review-required"&&x.adjudication.kind==="exception"&&project(x,pol).kind==="blocked"&&x.emitted.length===0,"stop");});
 check("watermark",()=>{const x=settle(active(),{...cfg,now:100,closedThrough:100});assert(x.kind==="pending"&&project(x,pol).records.length===0,"pending");});
 check("uncertain-request",()=>{const x=settle([request(1,1,"g",{verdict:"pending"})]);assert(x.kind==="review-required"&&project(x,pol).records.length===0,"uncertain");});
 check("duplicate-snapshot",()=>{const raw=[...active(),ev(4,4,"sub-interrupt","g","S",{cause:"outage",attribution:"non-player"})];const x=settle(raw);const again=settle(raw,cfg,x.ledger);assert(again.duplicate&&again.emitted.length===0&&JSON.stringify(project(x,pol))===JSON.stringify(project(again,pol)),"duplicate");});
 check("correction-hold",()=>{const x=settle([...active(),ev(4,4,"sub-interrupt","g","S",{cause:"outage",attribution:"non-player"})]);const ledger=correct(x.ledger,{match:"m",inning:"i1",revision:"r2",supersedes:"r1",reason:"review",evidenceRef:"synthetic",proposedResult:x.result});const p=project({...x,ledger},pol);assert(p.records[0].decision==="correction-hold"&&p.released===0&&p.held===1,"correction");});
 for(const attribution of ["player","non-player","undetermined"])for(const playerExpiry of ["consume","release"])for(const nonplayerExpiry of ["consume","release","hold"]){
  check(`synthetic-expiry-${attribution}-${playerExpiry}-${nonplayerExpiry}`,()=>{const a=disposition({offered:true,status:"expired",attribution},{playerExpiry,nonplayerExpiry});assert(a===(attribution==="player"?playerExpiry:attribution==="non-player"?nonplayerExpiry:"hold"),"expiry");});
 }
 return cases;
}

console.log(JSON.stringify(checks(api), null, 2));
