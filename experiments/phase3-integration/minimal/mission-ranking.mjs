// S04: research-only score projection for complete pairs/cycles. No production settlement.
import * as api from '../../../engine/adjudication/adjudicate.mjs';
import * as contract from '../../three-team-d021-contract/contract.mjs';

function verify(api,contract){
 const checks=[],rows=[];
 const norm=x=>typeof x==="bigint"?x.toString():Array.isArray(x)?x.map(norm):x&&typeof x==="object"?Object.fromEntries(Object.keys(x).sort().map(k=>[k,norm(x[k])])):x;
 const check=(id,actual,expected)=>{if(JSON.stringify(norm(actual))!==JSON.stringify(norm(expected)))throw Error(id+": "+JSON.stringify(norm(actual))+" != "+JSON.stringify(norm(expected)));checks.push(id)};
 const T=40,K=8n,Q=8n,D=80n;
 function run({id,teams,plan,subPoint,exception=false}){
   let ledger=api.emptyLedger();const records=[], inputs=[];
   for(const [index,p] of plan.entries()){
     const s=index*50,inning=`i${index+1}`,revision="r1",hunters=teams.filter(x=>x!==p.runner);
     const config={inning,s,T,W:3,V:2,now:s+45,closedThrough:s+43,hard:400,stop:exception&&index===plan.length-1?{kind:"safety",tick:s+10}:null,runner:p.runner,hunters,systemActors:["S"],mainPlan:[]};
     const ev=(seq,t,kind,target,actor=p.runner,extra={})=>({gate:true,inning,id:`e${seq}`,seq,tick:s+t,receipt:s+t,verdict:"verified",resolvedAt:s+t,kind,target,actor,...extra});
     const raw=p.sub?[ev(1,1,"request","g",p.runner,{deadline:s+10}),ev(2,2,"offer","g","S",{deadline:s+8,challengeLength:25}),ev(3,5,"accept","g"),ev(4,8,"sub-achieve","g")]:[];
     for(const h of p.capture)raw.push(ev(raw.length+1,20,"capture",null,h));
     const input={match:id,revision,config,raw,ledger};
     const source=api.settleWithBC(input);ledger=source.ledger;records.push({config,source,revision});inputs.push(input);
   }
   const tally=(current,allRecords)=>{
     const unique=new Map();
     for(const r of allRecords){
       if(r.source.kind!=="settled")return {kind:"hold"};
       const key=JSON.stringify([id,r.config.inning]);const old=unique.get(key);
       if(old&&JSON.stringify(norm(old.source.result))!==JSON.stringify(norm(r.source.result)))return {kind:"hold"};
       unique.set(key,r);
     }
     const ordered=[...unique.values()], history=ordered.map(r=>r.config.runner);
     if(!history.length||history.length%teams.length)return {kind:"hold"};
     for(let i=0;i<history.length;i+=teams.length){
       if(new Set(history.slice(i,i+teams.length)).size!==teams.length||history.slice(i,i+teams.length).some(t=>!teams.includes(t)))return {kind:"hold"};
       if(i&&history[i]===history[i-1])return {kind:"hold"};
     }
     if(current.corrections.some(c=>c.match===id))return {kind:"hold"};
     const runnerTotals=Object.fromEntries(teams.map(t=>[t,0n])),hunterTotals={...runnerTotals};
     for(const r of ordered){
       const {config,source,revision}=r,record=current.settlements.filter(x=>x.match===id&&x.inning===config.inning);
       if(record.length!==1||record[0].payload.revision!==revision||JSON.stringify(norm(record[0].payload.result))!==JSON.stringify(norm(source.result)))return {kind:"hold"};
       const result=source.result,L=BigInt(result.L);
       if(result.kind!=="normal"||result.T!==T)return {kind:"hold"};
       runnerTotals[config.runner]+=2n*K*L+D*subPoint*BigInt(result.sub.filter(x=>x.result.status==="achieved").length);
       if(teams.length===2)hunterTotals[config.hunters[0]]+=2n*K*(BigInt(T)-L);
       else {
         const alloc=contract.independentAllocation({teams,runner:config.runner,source:{...source,ledger:current},match:id,inning:config.inning,revision,Q:result.reason==="capture"?Q*(BigInt(T)-L):1n});
         if(alloc.kind!=="candidate-only")return {kind:"hold"};
         for(const t of teams)hunterTotals[t]+=alloc.pointsTwice[t];
       }
     }
     let groups;
     if(teams.length===3)groups=contract.rankM1({teams,history,runnerTotals,hunterTotals,normal:true}).groups;
     else {
       const [x,y]=teams,delta=runnerTotals[x]+hunterTotals[x]-runnerTotals[y]-hunterTotals[y];
       groups=delta===0n?[[x,y]]:delta>0n?[[x],[y]]:[[y],[x]];
     }
     return {kind:"candidate-only",denom:D,runnerTotals,hunterTotals,groups};
   };
   return {ledger,records,inputs,tally,observed:tally(ledger,records)};
 }
 const two=["A","B"],three=["A","B","C"];
 const pair=[{runner:"A",capture:["B"],sub:true},{runner:"B",capture:["A"]}];
 const cycle=[{runner:"A",capture:["B","C"],sub:true},{runner:"B",capture:["A","C"]},{runner:"C",capture:[]}];
 const scenarios=[
   {id:"pair-base-tie",teams:two,plan:pair,subPoint:0n,groups:[two]},
   {id:"pair-sub-breaks-tie",teams:two,plan:pair,subPoint:1n,groups:[["A"],["B"]]},
   {id:"pair-other-sub",teams:two,plan:[{...pair[0],sub:false},{...pair[1],sub:true}],subPoint:1n,groups:[["B"],["A"]]},
   {id:"cycle-base",teams:three,plan:cycle,subPoint:0n,groups:[["C"],["A","B"]]},
   {id:"cycle-sub-breaks-tie",teams:three,plan:cycle,subPoint:1n,groups:[["C"],["A"],["B"]]},
   {id:"cycle-all-cap",teams:three,plan:three.map(runner=>({runner,capture:[]})),subPoint:1n,groups:[three]},
   {id:"cycle-single-capture",teams:three,plan:[{runner:"A",capture:["B"]},{runner:"B",capture:["C"]},{runner:"C",capture:["A"]}],subPoint:1n,groups:[three]},
   {id:"pair-safety",teams:two,plan:pair,subPoint:1n,exception:true,groups:null},
   {id:"cycle-incomplete",teams:three,plan:cycle.slice(0,2),subPoint:1n,groups:null},
 ];
 for(const fixture of scenarios){
   const r=run(fixture),{id,groups,teams}=fixture;
   check(id+"-rank",r.observed.groups??null,groups);
   if(groups){
     check(id+"-duplicate",r.tally(r.ledger,[...r.records,r.records[0]]),r.observed);
     const first=r.records[0],replay=api.settleWithBC({...r.inputs[0],ledger:r.ledger});
     check(id+"-replay",[replay.duplicate,replay.emitted,replay.ledger],[true,[],r.ledger]);
     const corrected=api.correct(r.ledger,{match:id,inning:first.config.inning,revision:"r2",supersedes:first.revision,reason:"review",evidenceRef:"synthetic",proposedResult:{...first.source.result,sub:[]}});
     check(id+"-audit-only",[corrected.settlements,corrected.appliedEffects],[r.ledger.settlements,r.ledger.appliedEffects]);
     check(id+"-no-new-ranking",r.tally(corrected,r.records),{kind:"hold"});
     if(teams.length===2&&fixture.subPoint===0n){
       const pairs=r.records.map(x=>({pairId:"p1",inning:x.config.inning,kind:"normal",runner:x.config.runner,hunter:x.config.hunters[0],L:x.source.result.L,T:x.source.result.T}));
       check(id+"-d019-reference",api.comparePairs(pairs,teams),"tie");
     }
   }
   rows.push({fixture,observed:r.observed,inputs:r.inputs,ledger:r.ledger});
 }
 return {checks,rows:norm(rows)};
}

console.log(JSON.stringify(verify(api,contract),null,2));
