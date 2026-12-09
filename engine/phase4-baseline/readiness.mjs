// D034 research fixture: trusted records are not proof of actual readiness.
// Revocation or conflicting status blocks this plan until explicit replan.
// No automatic restart, authentication, or correction is enabled.
const tick=x=>Number.isSafeInteger(x)&&x>=0;
const id=x=>typeof x==='string'&&x.length>0;
export function readinessAt({teams,matchId,inning,version,now,receipts}){
  if(!Array.isArray(teams)||![2,3].includes(teams.length)||!Array.from(teams).every(id)||
    new Set(teams).size!==teams.length||![matchId,inning,version].every(id)||
    !tick(now)||!Array.isArray(receipts))throw new TypeError('readiness scope');
  const visible=receipts.filter(r=>r?.matchId===matchId&&r.inning===inning&&r.version===version&&
    teams.includes(r.team)&&r.trusted===true);
  if(visible.some(r=>!tick(r.receivedAt)))return {kind:'hold',reason:'malformed-readiness'};
  const known=visible.filter(r=>r.receivedAt<=now);
  if(known.some(r=>![r.issuedAt,r.receivedAt,r.validThrough].every(tick)||
    r.issuedAt>r.receivedAt||r.validThrough<r.issuedAt||!['ready','withdrawn'].includes(r.status)))
    return {kind:'hold',reason:'malformed-readiness'};
  for(const team of teams){
    const own=known.filter(r=>r.team===team);
    // No implicit reauthorization from later ready records in this fixture.
    if(own.some(r=>r.status==='withdrawn'))return {kind:'hold',reason:'withdrawn'};
    if(!own.some(r=>r.status==='ready'&&r.validThrough>=now))return {kind:'hold',reason:'missing-or-expired'};
  }
  return {kind:'candidate-only'};
}
export function fixtureReadiness({teams,matchId,inning,now,start,ready}){
  if(!ready)return [];
  return teams.map(team=>({team,matchId,inning,version:'plan-1',trusted:true,
    status:'ready',issuedAt:now,receivedAt:now,validThrough:start}));
}
// Two checks on the same plan: candidate at the preparation boundary,
// then a fresh read of the received prefix at actual start.
export function checkStart({teams,matchId,inning,now,start,ready,receipts}){
  const records=receipts??fixtureReadiness({teams,matchId,inning,now,start,ready});
  const scope={teams,matchId,inning,version:'plan-1',receipts:records};
  const candidate=readinessAt({...scope,now});
  if(candidate.kind!=='candidate-only')return {...candidate,at:now,stage:'candidate'};
  const final=readinessAt({...scope,now:start});
  if(final.kind!=='candidate-only')return {...final,at:start,stage:'start'};
  return {kind:'start',at:start};
}
