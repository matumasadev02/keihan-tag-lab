// D021 design-principle reference, not a production game engine.
// Trusted inputs only; no authentication, actual clocks, randomness or scoring constants.
const id=x=>typeof x==="string"&&x.length>0;
const nat=x=>typeof x==="bigint"&&x>=0n;
function checkTeams(teams){if(!Array.isArray(teams)||teams.length!==3||!teams.every(id)||new Set(teams).size!==3)throw Error("three distinct teams required");}
function checkHistory(teams,history){
 checkTeams(teams);if(!Array.isArray(history))throw Error("history");
 for(let i=0;i<history.length;i++)if(!teams.includes(history[i])||history[i]===history[i-1]||history.slice(i-i%3,i).includes(history[i]))throw Error("not an M1 completed prefix");
}
export function nextM1({teams,history,remaining,worst,stop=false}){
 checkHistory(teams,history);
 if(typeof remaining!=="bigint"||!nat(worst)||worst===0n||typeof stop!=="boolean")throw Error("budget");
 if(stop||remaining<0n)return {kind:"hold",candidates:[]};
 const used=history.length%3,need=BigInt(3-used)*worst;
 if(remaining<need)return {kind:used||!history.length?"hold":"normal-end",candidates:[]};
 const last=history.at(-1),inCycle=used?history.slice(-used):[];
 return {kind:"candidate-only",candidates:teams.filter(t=>t!==last&&!inCycle.includes(t)).sort(),reserve:need};
}
// The caller must supply the trusted current D020 ledger, not a stale pre-correction snapshot.
// Check the scoped settlement/revision and reject pending corrections before computing a candidate.
// Values are in half-Q units:
// 2*Q for a single captor, Q each for dual capture, so odd Q remains exact.
export function independentAllocation({teams,runner,source,match,inning,revision,Q}){
 checkTeams(teams);if(!teams.includes(runner)||!nat(Q)||Q===0n)throw Error("allocation input");
 if(![match,inning,revision].every(id)||source?.kind!=="settled"||!Array.isArray(source.ledger?.settlements)||!Array.isArray(source.ledger?.corrections))return {kind:"hold"};
 const records=source.ledger.settlements.filter(x=>x.match===match&&x.inning===inning);
 if(records.length!==1||records[0].payload?.revision!==revision||source.ledger.corrections.some(x=>x.match===match&&x.inning===inning))return {kind:"hold"};
 const canonical=x=>Array.isArray(x)?"["+x.map(canonical).join(",")+"]":x&&typeof x==="object"?"{"+Object.keys(x).sort().map(k=>JSON.stringify(k)+":"+canonical(x[k])).join(",")+"}":JSON.stringify(x);
 if(canonical(records[0].payload.result)!==canonical(source.result))return {kind:"hold"};
 const r=source.result,h=r?.captureTeams;
 if(r?.kind!=="normal"||r.score!==null||!["capture","cap"].includes(r.reason)||!Array.isArray(h)||new Set(h).size!==h.length||h.some(t=>t===runner||!teams.includes(t))||(r.reason==="capture"?h.length<1||h.length>2:h.length!==0)||!Number.isSafeInteger(r.L)||!Number.isSafeInteger(r.T)||r.T<=0||r.L<0||(r.reason==="capture"?r.L>=r.T:r.L!==r.T))return {kind:"hold"};
 const points=Object.fromEntries(teams.map(t=>[t,h.includes(t)?2n*Q/BigInt(h.length):0n]));
 return {kind:"candidate-only",captureTeams:[...h].sort(),pointsTwice:points};
}
// Exact ordering of role averages for a completed M1 cycle, in arbitrary common point units.
// Tie groups do not prescribe a numeric rank numbering convention or grant rank utility as points.
export function rankM1({teams,history,runnerTotals,hunterTotals,normal}){
 checkHistory(teams,history);
 if(normal!==true||!history.length||history.length%3!==0)return {kind:"hold"};
 for(const totals of [runnerTotals,hunterTotals])if(!totals||Object.keys(totals).length!==3||teams.some(t=>!Object.hasOwn(totals,t)||typeof totals[t]!=="bigint"))throw Error("score totals");
 const scores=teams.map(t=>({team:t,weighted:2n*runnerTotals[t]+hunterTotals[t]})).sort((a,b)=>a.weighted>b.weighted?-1:a.weighted<b.weighted?1:a.team<b.team?-1:a.team>b.team?1:0),groups=[];
 for(const x of scores){const last=groups.at(-1);if(last&&last.weighted===x.weighted)last.teams.push(x.team);else groups.push({weighted:x.weighted,teams:[x.team]});}
 return {kind:"candidate-only",groups:groups.map(x=>x.teams)};
}
