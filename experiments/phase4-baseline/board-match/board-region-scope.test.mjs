import assert from 'node:assert/strict';
import groups from '../../board-station-access/groups-rhk.json' with {type:'json'};
import {loadGraph} from '../../../scripts/validate-graph.mjs';
import {createDefaultBoardMatch,competitionStations,starts,facilities,syntheticRegionConfig} from './run.mjs';
import {regionFrame,regionOf} from '../../../engine/phase4-baseline/region-evidence.mjs';

const g9=new Set(groups.groups.find(g=>g.name==='G9').stations);
const eligible=competitionStations.filter(s=>!g9.has(s));
const byStation=Object.fromEntries(Object.keys(syntheticRegionConfig.regions).map(k=>[k,[]]));
for(const [i,s] of loadGraph().stations.map(s=>s.id).sort().entries())byStation[i<30?'group-a':'group-b'].push(s);
const config={...syntheticRegionConfig,regions:byStation};
const board=createDefaultBoardMatch({policyByRole:{runner:'P01',hunter:'P03'},regionConfig:config,eligibleStations:eligible});
assert.doesNotThrow(()=>board({teamCount:2,seed:0,encounter:'denied'}));

const excluded=[...g9].find(s=>!eligible.includes(s));
const position={mode:'station',stationId:excluded};
const expected=Object.entries(byStation).find(([,xs])=>xs.includes(excluded))[0];
assert.equal(regionOf(position,byStation),expected);
const notice=regionFrame({runner:'A',inning:1,slot:100,samples:[{inning:1,team:'A',observedAt:90,receivedAt:95,region:expected,verified:true}],maxAge:30,regionStations:byStation});
assert.deepEqual(notice,{slot:100,teamId:'A',region:expected,observedAt:90});
assert.equal(Object.hasOwn(notice,'stationId'),false);

// Existing callers that map exactly their competition scope remain accepted.
const legacy={...config,regions:{eligible:eligible}};
assert.doesNotThrow(()=>createDefaultBoardMatch({policyByRole:{runner:'P01',hunter:'P03'},regionConfig:legacy,eligibleStations:eligible}));

// End-to-end: the runner is observed at hk_juso, which G9 excludes as a
// competition endpoint. Membership must not suppress that station observation.
const probeConfig={...syntheticRegionConfig,publicationOffsets:[1665],observationDelaySeconds:0};
const probeStarts={runner:'kh_yodoyabashi',hunters:['jr_kyoto','jr_osaka']};
const probe={teamCount:2,seed:19,encounter:'denied',safetyAt:1666};
const full=createDefaultBoardMatch({policyByRole:{runner:'P01',hunter:'P03'},regionConfig:probeConfig,matchStarts:probeStarts,matchFacilities:[]})(probe);
const restricted=createDefaultBoardMatch({policyByRole:{runner:'P01',hunter:'P03'},regionConfig:probeConfig,eligibleStations:eligible,matchStarts:probeStarts,matchFacilities:[]})(probe);
const notices=run=>run.result.boardInnings[0].regionNotices;
assert.deepEqual(notices(full),notices(restricted));
assert.deepEqual(notices(restricted),[{slot:1965,teamId:'A',region:'group-a',observedAt:1965}]);
assert.ok(full.result.boardInnings[0].events.some(e=>e.at===1965&&e.team==='A'&&e.position?.stationId==='hk_juso'));
assert.equal(Object.hasOwn(notices(restricted)[0],'stationId'),false);
console.log('board region mapping accepts physical noncompetitive stops without exposing the observed station');
