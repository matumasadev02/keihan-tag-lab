import assert from 'node:assert/strict';
import groups from '../../board-station-access/groups-rhk.json' with {type:'json'};
import {loadGraph} from '../../../scripts/validate-graph.mjs';
import {loadBoardInput} from '../../../engine/phase4-baseline/board-input.mjs';
import {createBoardMatch} from '../../../engine/phase4-baseline/board-match.mjs';
import {clock,competitionStations,scheduleOptions,starts,facilities,syntheticRegionConfig} from './run.mjs';

const g9=new Set(groups.groups.find(g=>g.name==='G9').stations);
const eligible=competitionStations.filter(s=>!g9.has(s));
const boardFor=scope=>loadBoardInput({scheduleOptions,competitionStations:scope});
const probeConfig={...syntheticRegionConfig,publicationOffsets:[1665],observationDelaySeconds:0};
const probeStarts={runner:'kh_yodoyabashi',hunters:starts.hunters};
const settings=scope=>({board:boardFor(scope),clock,starts:probeStarts,facilities:[],K:8,Q:16,
  policyByRole:{runner:'P01',hunter:'P03'},regionConfig:probeConfig});
const scenario={teamCount:2,seed:19,encounter:'denied',safetyAt:1666};
const full=createBoardMatch(settings(competitionStations)) (scenario);
const restricted=createBoardMatch(settings(eligible))(scenario);
const notices=run=>run.result.boardInnings[0].regionNotices;
assert.deepEqual(notices(full),notices(restricted));
assert.deepEqual(notices(restricted),[{slot:1965,teamId:'A',region:'group-a',observedAt:1965}]);
assert.ok(full.result.boardInnings[0].events.some(e=>e.at===1965&&e.team==='A'&&e.position?.stationId==='hk_juso'));
assert.equal(Object.hasOwn(notices(restricted)[0],'stationId'),false);

// Region maps may cover every physical stop while the competitive set is smaller.
const allStops=loadGraph().stations.map(s=>s.id);
const allMap={...syntheticRegionConfig,regions:{'all-stops':allStops}};
assert.doesNotThrow(()=>createBoardMatch({...settings(eligible),regionConfig:allMap}));
// Previous callers mapping only competitive stations remain valid.
const scopedMap={...syntheticRegionConfig,regions:{'competitive-stops':eligible}};
assert.doesNotThrow(()=>createBoardMatch({...settings(eligible),regionConfig:scopedMap}));
console.log('G9-excluded station observations publish the same non-identifying region notice');
