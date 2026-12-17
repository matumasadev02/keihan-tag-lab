// Approved comparison design, pending integration review. Metadata only.
// Never execute a reserved group in this module. Existing pilot guards remain.
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {protocol,protocolHash,planGroups} from './phase5-b-pilot.mjs';

const expectedHash='1e0b4c530b17d6e77221e22dbdf10af193273c07836b9c926f3b06e49dc53e76';
export function finalComparisonContract(){
 if(protocolHash!==expectedHash||protocol.finalLocked!==true)throw Error('pilot protocol drift');
 const groups=planGroups('reserved');
 if(groups.length!==1024||new Set(groups.map(g=>g.id)).size!==1024||
    groups.some(g=>g.split!=='reserved'||g.seed<200000||g.seed>200127||g.conditions.length!==4))
   throw Error('reserved plan drift');
 const strata={};
 for(const g of groups){
   const k=[g.profile,g.teamCount,g.controls.phaseOffset,g.controls.rngOrder].join('/');
   strata[k]=(strata[k]??0)+1;
 }
 if(Object.keys(strata).length!==60)throw Error('strata drift');
 for(const p of protocol.profiles)for(const n of protocol.teams){
   const counts=Object.entries(strata).filter(([k])=>k.startsWith(p.id+'/'+n+'/')).map(([,v])=>v);
   if(counts.length!==(n===2?6:9)||counts.reduce((a,b)=>a+b,0)!==128||Math.max(...counts)-Math.min(...counts)>1)throw Error('assignment imbalance');
 }
 const value={
   schema:'phase5-final-b-comparison-contract-v1',comparison:'B',replacesComparison:'A',finalLocked:true,authorization:false,
   protocolHash,groups,expectedGroups:1024,expectedMatches:4096,expectedInnings:10240,strata,
   research:{stations:59,inningSeconds:1800,waitSeconds:60,missionWindowSeconds:600,noticeAfterIssueSeconds:660,Q:16,
     runnerMode:protocol.runnerMode,encounter:protocol.encounter,prediction:protocol.prediction,
     catalogueNodes:protocol.catalogueNodes,metricNodes:protocol.metricNodes},
   analysis:{
     primary:[{metric:'issued',factor:'catalogue'},{metric:'achieved',factor:'catalogue'},{metric:'survival',factor:'hunter'},{metric:'hunterPoints',factor:'hunter'}],
     weight:'equal-complete-seed/eight-groups/two-contrasts',bootstrap:{draws:20000,seed:80391,multiplier:1664525,increment:1013904223,modulus:4294967296,quantile:'linear',primaryCI:.9875,descriptiveCI:.95},
     score:{unit:'research-total-hunter-points-per-match',twoTeamMultiplier:16,threeTeamDenominator:3600,reportByTeamCount:true,reportPerInning:true},
     receipt:{groups:1024,minimumCompleteSeeds:122,totalSeeds:128,minimumNormalNumerator:19,minimumNormalDenominator:20,requireStrata:true,requirePaired:true,abnormalMetrics:null},
     sensitivity:'planned-group-conservative-bounds-not-confidence-interval',
     thresholds:{catalogue:{issuedLowerStrictlyAbove:.05,achievedLowerAtLeast:-.05},
       hunter:{survivalUpperStrictlyBelow:-.005,pointsLowerStrictlyAbove:.1,survivalUpperAtMost:.005,pointsLowerAtLeast:-.1},
       mandatoryViolations:0,predictionBudgetExhaustionRateAtMost:.05,predictionDenominator:'actual-forecast-required',zeroDenominator:'hold'}
   },
   executionGate:'separate-explicit-owner-authorization-after-reviewed-integration',
   adoption:'comparison-design-only'
 };
 return {...value,contractHash:createHash('sha256').update(JSON.stringify(value)).digest('hex')};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 if(process.argv.length!==2)throw Error('metadata only; no execution or unlock');
 console.log(JSON.stringify(finalComparisonContract()));
}
