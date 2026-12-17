import test from 'node:test';
import assert from 'node:assert/strict';
import {chooseEventBeliefAction} from '../phase5-policy/event-belief-action.mjs';
import {countPredictionAudit} from './belief-prediction-audit.mjs';
const baseline={actionId:'wait',rng:42};
const row={hint:{actionId:'wait'},readyAt:2,stationId:'a'};
const base={actions:{candidates:()=>[row]},at:1,start:0,cap:3,waitSeconds:1,ownStation:'a',
 context:{kind:'initial',arrivedAt:0},history:[],baseline,legalIds:['wait'],includePredictionAudit:true};
const estimated={kind:'estimated-belief',distribution:[{state:{mode:'station',stationId:'a'},mass:1}]};
test('no forecast, exhausted current, exhausted future and success counted separately',()=>{
 const run=(current,result)=>chooseEventBeliefAction({...base,estimator:{forecast:()=>({current,results:[{at:2,result}]})}});
 const no=chooseEventBeliefAction({...base,cap:2,estimator:{forecast:()=>{throw Error('must not call')}}});
 const exhausted=run({kind:'budget-exhausted'},null);
 const future=run(estimated,{kind:'budget-exhausted'});
 const success=run(estimated,estimated);
 const unknown=run({kind:'inconsistent-observation'},null);
 assert.deepEqual(no.predictionAudit,{required:false,budgetExhausted:false,reason:'no-forecast'});
 assert.equal(exhausted.predictionAudit.budgetExhausted,true);
 assert.equal(future.predictionAudit.budgetExhausted,true);
 assert.equal(success.predictionAudit.required,true);
 assert.equal(success.predictionAudit.budgetExhausted,false);
 assert.equal(unknown.predictionAudit.budgetExhausted,false);
 const counts=countPredictionAudit({boardInnings:[{researchActions:[no,exhausted,future,success,unknown]}]});
 assert.equal(counts.required,4);assert.equal(counts.budgetExhausted,2);assert.equal(counts.rate,.5);
 assert.equal(countPredictionAudit({boardInnings:[{researchActions:[no]}]}).rate,null);
});
test('default action output is unchanged and contains no audit',()=>{
 const args={...base,includePredictionAudit:false,estimator:{forecast:()=>({current:estimated,results:[{at:2,result:estimated}]})}};
 assert.deepEqual(chooseEventBeliefAction(args),{...baseline,reason:'belief-station-presence'});
});
