// Synthetic comparison for T02/T03, not a production start or restart rule.
function assess(input, mode="combined"){
  const {now,deadline,remainingRequired,teams,inning,version,receipts,safetyStop,priorPending,roleValid}=input;
  if (safetyStop || now>=deadline) return "exception";
  if (priorPending) return "hold";
  if (!roleValid) return "replan-or-end";
  const timeOK=deadline-now>=remainingRequired;
  const allReady=teams.every(team=>{
    const eligible=receipts.filter(r=>r.team===team && r.inning===inning && r.version===version && r.trusted===true && r.issuedAt<=now && r.validThrough>=now);
    return eligible.length>0 && eligible.every(r=>r.status==="ready");
  });
  if (mode!=="readiness-only" && !timeOK) return "replan-or-end";
  if (mode!=="clock-only" && !allReady) return "hold";
  return "start-candidate";
}

function run(){
  const ready=(team,patch={})=>({team,inning:2,version:1,status:"ready",trusted:true,issuedAt:95,validThrough:110,...patch});
  const base={teams:["a","b"],inning:2,version:1,now:100,deadline:200,remainingRequired:100,safetyStop:false,priorPending:false,roleValid:true,receipts:[ready("a"),ready("b")]};
  const S="start-candidate",H="hold",R="replan-or-end",E="exception";
  const cases=[
    ["exact-fit",{},[S,S,S]],
    ["one-second-spare",{deadline:201},[S,S,S]],
    ["one-second-short",{deadline:199},[R,S,R]],
    ["deadline",{deadline:100},[E,E,E]],
    ["missing-team",{receipts:[ready("a")]},[S,H,H]],
    ["not-ready",{receipts:[ready("a"),ready("b",{status:"not-ready"})]},[S,H,H]],
    ["wrong-inning",{receipts:[ready("a"),ready("b",{inning:1})]},[S,H,H]],
    ["old-version",{receipts:[ready("a"),ready("b",{version:0})]},[S,H,H]],
    ["expired",{receipts:[ready("a"),ready("b",{validThrough:99})]},[S,H,H]],
    ["valid-through-now",{receipts:[ready("a"),ready("b",{validThrough:100})]},[S,S,S]],
    ["duplicate",{receipts:[ready("a"),ready("b"),ready("b")]},[S,S,S]],
    ["conflicting",{receipts:[ready("a"),ready("b"),ready("b",{status:"not-ready"})]},[S,H,H]],
    ["untrusted",{receipts:[ready("a"),ready("b",{trusted:false})]},[S,H,H]],
    ["future-issued",{receipts:[ready("a"),ready("b",{issuedAt:101})]},[S,H,H]],
    ["wrong-team",{receipts:[ready("a"),ready("c")]},[S,H,H]],
    ["safety-stop",{safetyStop:true},[E,E,E]],
    ["prior-pending",{priorPending:true},[H,H,H]],
    ["prior-pending-at-deadline",{priorPending:true,deadline:100},[E,E,E]],
    ["invalid-role",{roleValid:false},[R,R,R]],
    ["three-team-ready",{teams:["a","b","c"],receipts:[ready("a"),ready("b"),ready("c")]},[S,S,S]],
    ["three-team-missing",{teams:["a","b","c"]},[S,H,H]],
    ["three-team-short",{teams:["a","b","c"],receipts:[ready("a"),ready("b"),ready("c")],remainingRequired:101},[R,S,R]],
    ["wait-exhausts-reserve",{now:101},[R,S,R]],
    ["safety-stop-at-deadline",{safetyStop:true,deadline:100},[E,E,E]]
  ];
  const modes=["clock-only","readiness-only","combined"];
  const rows=cases.map(([name,patch,expected])=>{
    const input={...base,...patch};
    const actual=modes.map(mode=>assess(input,mode));
    if(actual.some((value,i)=>value!==expected[i]))throw Error(`${name}: ${JSON.stringify(actual)} != ${JSON.stringify(expected)}`);
    return {name,input,expected,actual};
  });
  const count=modes.map((mode,i)=>({mode,startCandidates:rows.filter(r=>r.actual[i]===S).length,extraComparedWithCombined:rows.filter(r=>r.actual[i]===S&&r.actual[2]!==S).length}));
  return {cases:rows.length,checks:rows.length*modes.length,count,rows};
}

console.log(JSON.stringify(run(),null,2));
