// Research only: D020 end effects and audit-only correction; not a score engine.
import * as api from '../../../engine/adjudication/adjudicate.mjs';
function compare(api){
 const config={inning:"i1",s:0,T:100,W:10,V:5,now:115,closedThrough:110,hard:200,stop:null,runner:"R",hunters:["H1","H2"],systemActors:["S"],mainPlan:[{id:"m1",start:0,deadline:40}]};
 const ev=(seq,t,kind,target,actor="R",extra={})=>({gate:true,inning:"i1",id:`e${seq}`,seq,tick:t,receipt:t,verdict:"verified",resolvedAt:t,kind,target,actor,...extra});
 const raw=[ev(1,1,"request","s1","R",{deadline:10}),ev(2,2,"offer","s1","S",{deadline:8,challengeLength:30}),ev(3,3,"accept","s1"),ev(4,12,"sub-achieve","s1"),ev(5,20,"main-achieve","m1"),ev(6,50,"capture",null,"H1"),ev(7,50,"capture",null,"H2")];
 const run=(events=raw,cfg=config,ledger=api.emptyLedger())=>api.settleWithBC({match:"m1",revision:"v1",config:cfg,raw:events,ledger});
 const normal=run(),retry=run(raw,config,normal.ledger),pending=run(raw,{...config,now:51,closedThrough:51}),exception=run(raw,{...config,stop:{tick:45,kind:"safety"}});
 const changed=run(raw.filter(e=>e.actor!=="H2"),config,normal.ledger);
 const request={match:"m1",inning:"i1",revision:"v2",supersedes:"v1",reason:"new-evidence",evidenceRef:"synthetic",proposedResult:{captureTeams:["H1"]}};
 const correction=api.correct(normal.ledger,request);
 const shares=x=>x.kind!=="settled"?null:x.result.captureTeams.map(team=>({team,share:1/x.result.captureTeams.length}));
 const subEffects=x=>x.emitted.filter(e=>e.payload.type==="sub"&&e.payload.status==="achieved").length;
 const checks=[],ck=(n,v)=>{if(!v)throw Error(n);checks.push(n);};
 ck("normal",normal.kind==="settled"&&normal.emitted.length===2);
 ck("simultaneous",JSON.stringify(shares(normal))===JSON.stringify([{team:"H1",share:.5},{team:"H2",share:.5}]));
 ck("nonempty-effects",subEffects(normal)===1&&new Set(normal.emitted.map(e=>e.id)).size===2);
 ck("retry",retry.kind==="settled"&&retry.duplicate&&retry.emitted.length===0&&JSON.stringify(retry.ledger)===JSON.stringify(normal.ledger));
 ck("pending",pending.kind==="pending"&&pending.emitted.length===0&&shares(pending)===null);
 ck("exception",exception.kind==="review-required"&&exception.emitted.length===0&&shares(exception)===null);
 ck("conflict",changed.kind==="review-required"&&changed.why==="settlement-conflict"&&changed.emitted.length===0&&JSON.stringify(changed.ledger)===JSON.stringify(normal.ledger));
 ck("correction-review",correction.corrections.length===1&&correction.corrections[0].status==="review-required");
 ck("correction-no-effect",JSON.stringify(correction.settlements)===JSON.stringify(normal.ledger.settlements)&&JSON.stringify(correction.appliedEffects)===JSON.stringify(normal.ledger.appliedEffects));
 ck("correction-retry-rejected",(()=>{try{api.correct(correction,request);return false;}catch(e){return e.message==="duplicate correction revision";}})());
 return {checks,rows:[["normal",normal],["retry",retry],["pending",pending],["exception",exception],["conflict",changed]].map(([id,x])=>({id,kind:x.kind,emitted:x.emitted.length,shares:shares(x),subEffects:subEffects(x)})),correction:{status:correction.corrections[0].status,appliedEffects:correction.appliedEffects.length}};
}
console.log(JSON.stringify(compare(api),null,2));
