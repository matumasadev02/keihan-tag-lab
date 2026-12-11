import assert from 'node:assert/strict';
import {runFourStationControl} from './four-station-match-control.mjs';
const r=runFourStationControl();
assert.equal(r.summary.pairs,4);assert.equal(r.summary.completePairs,4);
assert.deepEqual(runFourStationControl(),r);
for(const p of r.pairs)for(const s of p.sides){
 assert.equal(s.match.result.kind,'normal');assert.equal(s.match.result.innings.length,2);
 assert.equal(s.audits.length,2);assert.ok(s.audits.every(a=>a.kind==='enumerated'&&a.history.length===2));
 assert.equal(s.row.value,s.match.result.innings.reduce((sum,i)=>sum+i.main.filter(m=>m.result?.status==='achieved').length,0));
}
console.log('FOUR_STATION_MATCH_SUMMARY '+JSON.stringify({pairs:r.summary.pairs,completePairs:r.summary.completePairs,meanDifference:r.summary.meanDifference,achieved:{P02:r.pairs.reduce((s,p)=>s+p.sides[0].row.value,0),P04:r.pairs.reduce((s,p)=>s+p.sides[1].row.value,0)}}));
