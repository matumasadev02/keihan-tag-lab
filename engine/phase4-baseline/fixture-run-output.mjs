import {createHash} from 'node:crypto';
import {runClockedPair} from './clocked-pair.mjs';
import {runThreeCycle} from './three-cycle.mjs';
// Research-only serial adapter for the 4-station fixture. No filesystem
// checkpoint, worker, benchmark, or external runtime is enabled.
export function canonicalJSON(x){
  if(x===null||typeof x==='string'||typeof x==='boolean'||Number.isSafeInteger(x))return JSON.stringify(x);
  if(Array.isArray(x)){
    if(Array.from(x).some((_,i)=>!Object.hasOwn(x,i)))throw new TypeError('sparse array');
    return '['+x.map(canonicalJSON).join(',')+']';
  }
  if(x&&Object.getPrototypeOf(x)===Object.prototype)
    return '{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonicalJSON(x[k])).join(',')+'}';
  throw new TypeError('noncanonical research value');
}
export const digest=x=>createHash('sha256').update(canonicalJSON(x)).digest('hex');
const id=x=>typeof x==='string'&&x.length>0;
const seed=x=>Number.isInteger(x)&&x>=0&&x<=0xffffffff;
const allowed=['encounter','safetyAt','extendedRailFixture','policyByRole','missionByRunner','subPoint','K','Q'];
export function prepareFixtureBatch({codeVersion,teamCount,seeds,options={}}){
  if(!/^[a-f0-9]{40}$/.test(codeVersion)||![2,3].includes(teamCount)||!Array.isArray(seeds)||
    !seeds.length||seeds.length>100||!Array.from(seeds).every(seed)||new Set(seeds).size!==seeds.length||
    !options||Object.getPrototypeOf(options)!==Object.prototype||Object.keys(options).some(k=>!allowed.includes(k)))
    throw new TypeError('fixture batch');
  const config={schema:'phase4-fixture-run-v1',codeVersion,boardVersion:'four-station-v1',teamCount,seeds:[...seeds],options:structuredClone(options)};
  const inputHash=digest(config);
  return {config,inputHash};
}
export function runFixtureIndex(prepared,index){
    const {config,inputHash}=prepared;
    const {teamCount,seeds,options}=config;
    if(digest(config)!==inputHash||!Number.isInteger(index)||index<0||index>=seeds.length)throw new TypeError('fixture index');
    const s=seeds[index];
    const runId=inputHash+':'+index;
    const args={K:8,Q:8,...options,seed:s,matchId:runId};
    const internal=(teamCount===2?runClockedPair:runThreeCycle)(args);
    const groups=internal.kind==='normal'?(teamCount===2?
      (internal.winner==='tie'?[['A','B']]:id(internal.winner)?[[internal.winner],[internal.winner==='A'?'B':'A']]:null):
      internal.rankGroups):null;
    const status=internal.kind==='normal'&&groups!==null?'normal':internal.timeline.some(e=>e.kind==='settlement'&&e.status==='exception')?'exception':'hold';
    const settled=internal.innings;
    const summary={runId,inputHash,seed:s,status,reason:internal.reason,rankGroups:status==='normal'?groups:null,
      metrics:{capture:{numerator:settled.filter(i=>i.reason==='capture').length,denominator:settled.length},
        cap:{numerator:settled.filter(i=>i.reason==='cap').length,denominator:settled.length},
        subAchieved:{numerator:settled.reduce((n,i)=>n+i.sub.filter(x=>x.result.status==='achieved').length,0),
          denominator:settled.reduce((n,i)=>n+i.sub.length,0)}},
      internalHash:digest(internal)};
    return {summary,resultHash:digest(summary),internal};
}
export function runFixtureBatch(input){
  const prepared=prepareFixtureBatch(input);
  return {...prepared,records:prepared.config.seeds.map((_,i)=>runFixtureIndex(prepared,i))};
}
// Only aggregate summaries, not internal observations or action logs.
export function summaryJSONL(batch){
  return batch.records.map(({summary,resultHash})=>canonicalJSON({...summary,resultHash})).join('\n')+'\n';
}
// In-memory identity check. Conflicts are not overwritten.
export function reconcileSummaries(existing,incoming){
  const rows=new Map();
  for(const r of [...existing,...incoming]){
    const {resultHash,...summary}=r;
    if(!id(summary.runId)||digest(summary)!==resultHash)return {kind:'hold',reason:'hash-mismatch'};
    if(rows.has(summary.runId)&&rows.get(summary.runId).resultHash!==resultHash)return {kind:'hold',reason:'identity-conflict'};
    rows.set(summary.runId,r);
  }
  return {kind:'candidate-only',rows:[...rows.values()].sort((a,b)=>a.runId<b.runId?-1:a.runId>b.runId?1:0)};
}
