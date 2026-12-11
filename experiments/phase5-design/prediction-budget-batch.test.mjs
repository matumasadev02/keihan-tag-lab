import assert from 'node:assert/strict';
import {cases,summarize} from './prediction-budget-batch.mjs';
assert.equal(cases.length,16);assert.equal(new Set(cases.map(c=>c.id)).size,16);
const records=cases.map(c=>({id:c.id,row:{metrics:{issued:{state:'normal',value:2},achieved:{value:2},survival:{value:3600},captures:{value:0}},reasons:{'public-hunter-avoidance':10},failures:c.config==='aggregate-10000'?{'budget-exhausted':1}:{},measurements:{elapsedMs:1,processMaxRssKiB:100},forecastWork:5}}));
assert.equal(summarize(records).provisionalCandidate,'aggregate-20000');
assert.equal(summarize(records.slice(1)).provisionalCandidate,null);
assert.equal(summarize(records.slice(1)).complete,false);
assert.throws(()=>summarize([...records,records[0]]));
console.log('PREDICTION_BUDGET_BATCH isolated case plan and provisional selection gates passed');
