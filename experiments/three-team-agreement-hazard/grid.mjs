// Research-only B13/B16/B19 matched hazard contrasts; do not change legacy saved grids.
export const modes=Object.freeze(["low","symmetric","high"]);
export const key=c=>JSON.stringify([c.B,c.model,c.share,c.bonus,c.mode,c.simultaneous,c.objective,c.selection]);
export function cases(mode,B=13){
 if(![13,16,19].includes(B))throw Error("unknown time budget");
 if(!modes.includes(mode)&&mode!=="asymmetric")throw Error("unknown hazard mode");
 return ["M0","M1","M2"].flatMap(model=>[0,2,3,5].flatMap(share=>["pursue","wait"].map(selection=>({B,model,share,bonus:1,mode,simultaneous:"attributed",objective:"roleRank",selection}))));
}
const check=(v,msg)=>{if(!v)throw Error(msg);};
const near=(a,b)=>check(typeof a==="number"&&typeof b==="number"&&Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=1e-9,`mismatch: ${a} != ${b}`);
const sum=a=>a.reduce((s,x)=>s+x,0);
export function compare(a,b){
 if(typeof b==="number"){near(a,b);return;}
 if(b!==null&&typeof b==="object"){
  check(a!==null&&typeof a==="object"&&Array.isArray(a)===Array.isArray(b),"shape");
  const ak=Object.keys(a).sort(),bk=Object.keys(b).sort();
  check(JSON.stringify(ak)===JSON.stringify(bk),"keys");
  for(const k of bk)compare(a[k],b[k]);return;
 }
 check(a===b,"value mismatch");
}
function index(rows,mode,B){
 check(Array.isArray(rows)&&rows.length===24,"grid size");
 const map=new Map(rows.map(x=>[key(x),x]));
 check(map.size===24&&cases(mode,B).every(c=>map.has(key(c))),"grid keys");
 return map;
}
export function validateSaved(rows,mode,baseline,limits,B=13){
 check(modes.includes(mode),"not a new hazard mode");
 const prior=index(baseline,"asymmetric",B);index(rows,mode,B);
 for(const row of rows){
  check(row.status==="verified","unresolved saved condition");
  const old=prior.get(key({...row,mode:"asymmetric"}));
  for(const k of ["states","terminalStates","edges"])check(row[k]===old[k],"support graph mismatch: "+k);
  check(row.states===row.expanded&&row.states+row.terminalStates<=limits.states&&row.workEdges<=limits.edges,"budget");
  check(Number.isFinite(row.maxRegret)&&row.maxRegret>=0&&row.maxRegret<=1e-10&&Number.isFinite(row.maxSubgameRegret)&&row.maxSubgameRegret>=0&&row.maxSubgameRegret<=1e-8,"regret");
  const f=row.forward;near(f.mass,1);near(f.active+f.innings+f.unused+1,row.B);near(sum(f.utility),1.5);
  for(const k of ["strictDelayProbability","strictWaitProbability","mixedProbability","waitCaptureProbability"])check(Number.isFinite(f[k])&&f[k]>=0&&f[k]<=1+1e-9,"probability");
  for(let j=0;j<3;j++){near(f.utility[j],row.utility[j]);check(f.strictWaitingPartnerPoints[j]<=f.waitingPartnerPoints[j]+1e-9&&f.waitingPartnerPoints[j]<=f.partnerPoints[j]+1e-9,"partner points");}
  if(row.share===0)near(sum(f.partnerPoints),0);
 }
}
