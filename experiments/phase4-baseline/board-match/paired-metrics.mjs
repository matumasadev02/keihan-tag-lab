import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

const sides=['baseline','treatment'];
const statuses=['completed','pending','exception','failure'];
const isRecord=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const stable=x=>JSON.stringify(x);

function reject(message){throw new TypeError(`invalid paired comparison: ${message}`);}

function sideStatus(side){
  if(side.error||!isRecord(side.run)||!isRecord(side.run.result))return 'failure';
  const timeline=side.run.result.timeline;
  if(Array.isArray(timeline)&&timeline.some(e=>e?.kind==='settlement'&&e.status==='exception'))return 'exception';
  if(side.run.result.kind==='normal')return 'completed';
  if(['review-required','blocked'].includes(side.run.result.kind))return 'pending';
  reject(`cannot classify result kind ${side.run.result.kind}`);
}

function validateSide(side,label,pair){
  if(!isRecord(side))reject(`missing ${label} side`);
  const status=sideStatus(side);
  const result=side.run?.result;
  if(side.status!==undefined){
    if(!statuses.includes(side.status))reject(`unknown side status ${side.status}`);
    if(side.status!==sideStatus(side))reject(`${label} status contradicts its run record`);
  }
  if(side.run){
    const scenario=side.run.scenario;
    if(!isRecord(scenario)||scenario.teamCount!==pair.teamCount||scenario.seed!==pair.seed||scenario.encounter!==pair.encounter)reject(`${label} run scenario does not match its pair`);
  }
  if(status==='completed'){
    if(!isRecord(result)||result.kind!=='normal'||!Array.isArray(result.innings)||!Array.isArray(result.timeline))reject(`${label} completed result is malformed`);
    const settled=result.timeline.filter(e=>e?.kind==='settlement'&&e.status==='settled').length;
    const resolved=result.timeline.filter(e=>e?.kind==='settlement'&&['settled','exception'].includes(e.status)).length;
    if(settled!==result.innings.length||resolved!==result.innings.length)reject(`${label} inning and settlement counts disagree`);
    for(const inning of result.innings)if(!['capture','cap'].includes(inning?.reason))reject(`${label} has an unsupported normal inning reason`);
  } else if(result!==undefined&&!isRecord(result)) reject(`${label} result is malformed`);
  return {status,result};
}

function outcome(result){return {kind:result.kind,reason:result.reason??null,winner:result.winner??null,rankGroups:result.rankGroups??null,
  innings:result.innings?.map(i=>({reason:i.reason,captureTeams:i.captureTeams??[],score:i.score??null,allocation:i.allocation??null}))??null};}

function rateDifference(totals, omitted, event){
  const numerator=Object.fromEntries(sides.map(side=>[side,totals[side][event]-omitted[side][event]]));
  const denominator=Object.fromEntries(sides.map(side=>[side,totals[side].innings-omitted[side].innings]));
  if(!denominator.baseline||!denominator.treatment)return null;
  const n=BigInt(numerator.treatment)*BigInt(denominator.baseline)-BigInt(numerator.baseline)*BigInt(denominator.treatment);
  const d=BigInt(denominator.treatment)*BigInt(denominator.baseline);
  return {n,d,value:Number(n)/Number(d),denominatorBySide:denominator};
}

function sensitivity(stats,event){
  if(stats.length<2)return {eligiblePairs:stats.length,validDeletions:0,min:null,max:null};
  const totals=Object.fromEntries(sides.map(side=>[side,{innings:0,capture:0,cap:0}]));
  for(const row of stats)for(const side of sides)for(const key of ['innings','capture','cap'])totals[side][key]+=row[side][key];
  const deletions=stats.map(row=>({row,difference:rateDifference(totals,row,event)})).filter(x=>x.difference!==null);
  if(!deletions.length)return {eligiblePairs:stats.length,validDeletions:0,min:null,max:null};
  deletions.sort((a,b)=>{const x=a.difference,y=b.difference,delta=x.n*y.d-x.d*y.n;return delta<0n?-1:delta>0n?1:0;});
  const endpoint=x=>({value:x.difference.value,exactFraction:`${x.difference.n}/${x.difference.d}`,
    denominatorBySide:x.difference.denominatorBySide,excludedScenario:{teamCount:x.row.teamCount,seed:x.row.seed,encounter:x.row.encounter}});
  return {eligiblePairs:stats.length,validDeletions:deletions.length,min:endpoint(deletions[0]),max:endpoint(deletions.at(-1))};
}

function aggregate(input){
  if(!isRecord(input)||typeof input.experiment!=='string'||!Array.isArray(input.pairs)||input.pairs.length===0)reject('expected one comparison object with a nonempty pairs array');
  const seen=new Set(), groups=new Map();
  const mismatchedOutcomes=[],excluded=[];
  for(const [index,pair] of input.pairs.entries()){
    if(!isRecord(pair)||!Number.isSafeInteger(pair.teamCount)||pair.teamCount<2||!Number.isSafeInteger(pair.seed)||pair.seed<0||typeof pair.encounter!=='string')reject(`malformed pair at index ${index}`);
    const key=stable([pair.teamCount,pair.seed,pair.encounter]);
    if(seen.has(key))reject(`duplicate scenario at index ${index}`);
    seen.add(key);
    if(!isRecord(pair.sides))reject(`missing sides at index ${index}`);
    const left=validateSide(pair.sides.baseline,`baseline at index ${index}`,pair),right=validateSide(pair.sides.treatment,`treatment at index ${index}`,pair);
    let group=groups.get(pair.teamCount);
    if(!group){group={pairCount:0,sides:Object.fromEntries(sides.map(side=>[side,{statusCounts:Object.fromEntries(statuses.map(s=>[s,0])),outcomeCounts:new Map()}])),bothNormalRows:[],bothNormal:{matches:0,settledInnings:{baseline:0,treatment:0},baseline:{captureInnings:0,timeoutInnings:0},treatment:{captureInnings:0,timeoutInnings:0}}};groups.set(pair.teamCount,group);}
    group.pairCount++;
    for(const [name,value] of [['baseline',left],['treatment',right]]){
      const stats=group.sides[name];stats.statusCounts[value.status]++;
      if(value.result){const projection=outcome(value.result),fingerprint=stable(projection),entry=stats.outcomeCounts.get(fingerprint);
        stats.outcomeCounts.set(fingerprint,{outcome:projection,count:(entry?.count??0)+1});}
    }
    if(left.status==='completed'&&right.status==='completed'){
      const a=outcome(left.result),b=outcome(right.result);
      if(stable(a)!==stable(b))mismatchedOutcomes.push({teamCount:pair.teamCount,seed:pair.seed,encounter:pair.encounter,baseline:a,treatment:b});
      const matched=group.bothNormal;matched.matches++;
      const row={teamCount:pair.teamCount,seed:pair.seed,encounter:pair.encounter};
      for(const [name,value] of [['baseline',left.result],['treatment',right.result]]){
        const capture=value.innings.filter(i=>i.reason==='capture').length,timeout=value.innings.filter(i=>i.reason==='cap').length;
        matched[name].captureInnings+=capture;matched[name].timeoutInnings+=timeout;
        matched.settledInnings[name]+=value.innings.length;
        row[name]={innings:value.innings.length,capture,cap:timeout};
      }
      group.bothNormalRows.push(row);
    }else if(left.status!=='completed'||right.status!=='completed'){
      excluded.push({teamCount:pair.teamCount,seed:pair.seed,encounter:pair.encounter,baselineStatus:left.status,treatmentStatus:right.status,reason:'both sides must have normal adjudicated results'});
    }
  }
  const byTeamCount=Object.fromEntries([...groups.entries()].sort((a,b)=>a[0]-b[0]).map(([teamCount,g])=>{
    const m=g.bothNormal;
    const sideOutput=Object.fromEntries(sides.map(side=>[side,{statusCounts:g.sides[side].statusCounts,
      outcomes:[...g.sides[side].outcomeCounts.values()]}]));
    const captureDelta=m.treatment.captureInnings-m.baseline.captureInnings,timeoutDelta=m.treatment.timeoutInnings-m.baseline.timeoutInnings;
    const sideRates=Object.fromEntries(sides.map(side=>{const denominator=m.settledInnings[side];return [side,{settledInnings:denominator,
      capture:{numerator:m[side].captureInnings,denominator,value:denominator?m[side].captureInnings/denominator:null},
      timeout:{numerator:m[side].timeoutInnings,denominator,value:denominator?m[side].timeoutInnings/denominator:null}}];}));
    const captureRateDelta=sideRates.baseline.capture.value===null||sideRates.treatment.capture.value===null?null:sideRates.treatment.capture.value-sideRates.baseline.capture.value;
    const timeoutRateDelta=sideRates.baseline.timeout.value===null||sideRates.treatment.timeout.value===null?null:sideRates.treatment.timeout.value-sideRates.baseline.timeout.value;
    return [teamCount,{pairCount:g.pairCount,sides:sideOutput,bothNormal:{matches:m.matches,settledInningsBySide:m.settledInnings,
      innings:{baseline:m.baseline,treatment:m.treatment},ratesBySide:sideRates,delta:{captureInnings:captureDelta,timeoutInnings:timeoutDelta,denominatorMatches:m.matches,
        captureInningsPerMatch:{numerator:captureDelta,denominator:m.matches,value:m.matches?captureDelta/m.matches:null},
        timeoutInningsPerMatch:{numerator:timeoutDelta,denominator:m.matches,value:m.matches?timeoutDelta/m.matches:null},
        captureRate:{value:captureRateDelta,baselineDenominator:sideRates.baseline.capture.denominator,treatmentDenominator:sideRates.treatment.capture.denominator},
      timeoutRate:{value:timeoutRateDelta,baselineDenominator:sideRates.baseline.timeout.denominator,treatmentDenominator:sideRates.treatment.timeout.denominator}},
      leaveOnePairOut:{captureRateDifference:sensitivity(g.bothNormalRows,'capture'),capRateDifference:sensitivity(g.bothNormalRows,'cap')}}}];
  }));
  return {format:'phase4-paired-metrics-v1',experiment:input.experiment,sourcePairCount:input.pairs.length,byTeamCount,mismatchedOutcomes,excludedPairs:excluded,
    limitations:['固定された合成シナリオの集計であり、一般的な効果や実地での安全性を示さない。','チーム数・シード・遭遇条件が一致するペアだけを一組として扱い、保留・例外・実行失敗を両側通常終了の差分から除く。','0件は対象条件で観測されなかったことを示すだけで、発生可能性がないことを示さない。']};
}

export {aggregate as aggregatePairedComparison};

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [path,...extra]=process.argv.slice(2);
  if(!path||extra.length)throw new TypeError('usage: node paired-metrics.mjs <comparison.json>');
  const input=JSON.parse(readFileSync(path,'utf8'));
  console.log(JSON.stringify(aggregate(input),null,2));
}
