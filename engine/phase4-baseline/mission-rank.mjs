import {independentAllocation,rankM1} from '../../experiments/three-team-d021-contract/contract.mjs';
const id=x=>typeof x==='string'&&x.length>0;
const nat=x=>Number.isSafeInteger(x)&&x>=0;
const canon=x=>Array.isArray(x)?'['+x.map(canon).join(',')+']':x&&typeof x==='object'?'{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canon(x[k])).join(',')+'}':JSON.stringify(x);
const hold=()=>({kind:'hold',groups:null});
// Pure projection of a complete, ordered normal match; caller supplies
// authoritative role history and current D020 ledger. No new effects.
// Q is the three-team capture pool coefficient only; two teams use symmetric K.
export function missionRank({match,teams,T,K,Q=K,subPoint,normal,innings,ledger}){
  if(!id(match)||!Array.isArray(teams)||![2,3].includes(teams.length)||!Array.from(teams).every(id)||
    new Set(teams).size!==teams.length||!nat(T)||!T||!nat(K)||!K||!nat(Q)||!Q||!nat(subPoint))
    throw new TypeError('research score config');
  if(normal!==true||!Array.isArray(innings)||!Array.isArray(ledger?.settlements)||!Array.isArray(ledger?.corrections)||
    ledger.corrections.some(c=>c.match===match))return hold();
  const unique=new Map();
  for(const row of innings){
    if(!id(row?.inning)||!id(row.revision)||!teams.includes(row.runner)||row.source?.kind!=='settled'||row.source.proof!=='direct')return hold();
    const old=unique.get(row.inning);
    const signature=canon([row.revision,row.runner,row.source.result]);
    if(old&&old.signature!==signature)return hold();
    if(!old)unique.set(row.inning,{row,signature});
  }
  const ordered=[...unique.values()].map(x=>x.row),history=ordered.map(x=>x.runner);
  const scoped=ledger.settlements.filter(x=>x.match===match);
  if(!history.length||history.length%teams.length||scoped.length!==ordered.length)return hold();
  for(let i=0;i<history.length;i+=teams.length){
    if(new Set(history.slice(i,i+teams.length)).size!==teams.length||(i&&history[i]===history[i-1]))return hold();
  }
  const runnerTotals=Object.fromEntries(teams.map(t=>[t,0n])),hunterTotals={...runnerTotals};
  const denominator=2n*BigInt(T);
  for(const {inning,revision,runner,source} of ordered){
    const records=scoped.filter(x=>x.inning===inning),r=source.result;
    if(records.length!==1||records[0].payload?.revision!==revision||canon(records[0].payload.result)!==canon(r)||
      r?.kind!=='normal'||r.T!==T||!nat(r.L)||r.L>T||!Array.isArray(r.sub)||!Array.isArray(r.captureTeams)||
      (r.reason==='cap'?(r.L!==T||r.captureTeams.length!==0):r.reason!=='capture'||r.L>=T||!r.captureTeams.length)||
      new Set(r.captureTeams).size!==r.captureTeams.length||r.captureTeams.some(t=>t===runner||!teams.includes(t)))return hold();
    const sub=r.sub.filter(x=>x.result?.status==='achieved').length;
    runnerTotals[runner]+=2n*BigInt(K)*BigInt(r.L)+denominator*BigInt(subPoint)*BigInt(sub);
    if(teams.length===2){
      const hunter=teams.find(t=>t!==runner);
      hunterTotals[hunter]+=2n*BigInt(K)*BigInt(T-r.L);
    }else{
      const alloc=independentAllocation({teams,runner,source:{...source,ledger},match,inning,revision,
        Q:r.reason==='capture'?BigInt(Q)*BigInt(T-r.L):1n});
      if(alloc.kind!=='candidate-only')return hold();
      for(const t of teams)hunterTotals[t]+=alloc.pointsTwice[t];
    }
  }
  let groups;
  if(teams.length===3)groups=rankM1({teams,history,runnerTotals,hunterTotals,normal:true}).groups;
  else{
    const [a,b]=teams,d=runnerTotals[a]+hunterTotals[a]-runnerTotals[b]-hunterTotals[b];
    groups=d===0n?[[a,b]]:d>0n?[[a],[b]]:[[b],[a]];
  }
  const serialize=x=>Object.fromEntries(teams.map(t=>[t,x[t].toString()]));
  return {kind:'candidate-only',denominator:denominator.toString(),runnerTotals:serialize(runnerTotals),hunterTotals:serialize(hunterTotals),groups};
}
