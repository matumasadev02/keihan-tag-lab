// Research-only baseline; not adopted rules.

function capture(){
 // Abstract evidence contract, not a physical distance criterion or capture authority.
 function classify(x,mode){if(x.safety)return "exception";if(x.communication==="missing"||x.evidence==="unknown")return "pending";if(x.evidence==="conflict"||x.facility==="prohibited"||x.place==="different")return "invalid";if(x.facility!=="permitted")return "pending";if(x.place!=="same")return "pending";if(mode==="station-only")return "candidate";return x.encounter==="verified"?"candidate":x.encounter==="denied"?"invalid":"pending";}
 const base={place:"same",facility:"permitted",communication:"available",evidence:"verified",encounter:"verified",safety:false};
 const cases=[["same-station",{}],["same-station-no-encounter",{encounter:"unknown"}],["different-zone",{encounter:"denied"}],["different-station",{place:"different"}],["unknown-place",{place:"unknown"}],["facility-unknown",{facility:"unknown"}],["facility-prohibited",{facility:"prohibited"}],["missing",{communication:"missing"}],["conflict",{evidence:"conflict"}],["unknown-evidence",{evidence:"unknown"}],["safety",{safety:true}],["safety-missing",{safety:true,communication:"missing"}]];
 const rows=cases.map(([id,p])=>{const x={...base,...p};return {id,stationOnly:classify(x,"station-only"),encounterRequired:classify(x,"encounter")};});
 const checks=[];const check=(n,v)=>{if(!v)throw Error(n);checks.push(n);};check("same-station-counterexample",rows[1].stationOnly==="candidate"&&rows[1].encounterRequired==="pending");check("different-zone",rows[2].encounterRequired==="invalid");check("no-evidence",rows[9].encounterRequired==="pending");check("missing",rows[7].encounterRequired==="pending");check("safety-priority",rows.slice(-2).every(x=>x.stationOnly==="exception"&&x.encounterRequired==="exception"));check("prohibited",rows[6].encounterRequired==="invalid");check("only-verified-encounter",rows.filter(x=>x.encounterRequired==="candidate").length===1);return {checks,rows};
}
console.log(JSON.stringify(capture(),null,2));
