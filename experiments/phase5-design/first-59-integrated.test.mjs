import assert from 'node:assert/strict';
import {createBoardMatch} from '../../engine/phase4-baseline/board-match.mjs';
import {first59Settings,runFirst59Integrated} from './first-59-integrated.mjs';
const {p,base,researchLoop}=first59Settings();
assert.throws(()=>createBoardMatch({...base,researchLoop:{...researchLoop,eventMode:false}}),TypeError);
const summaries=[];
for(const encounter of ['denied','verified']){
 const r=runFirst59Integrated({encounter});
 assert.equal(r.trials.length,4);
 for(const t of r.trials){
   const result=t.match.result;
   if(encounter==='denied')assert.equal(result.kind,'normal');
   if(t.metrics.normal){
     assert.equal(result.innings.length,2);assert.equal(result.ledger.settlements.length,2);
     assert.ok(t.metrics.achieved<=t.metrics.issued);
     for(const i of result.innings){
       const [sn,sd]=i.score.runner.split('/').map(Number),[hn,hd]=i.score.hunter.split('/').map(Number);
       assert.equal(sn*i.T,sd*i.L);assert.equal(hn*i.T,hd*(i.T-i.L));
       for(const m of i.main)if(m.result?.status==='achieved')assert.ok(m.result.t>m.start&&m.result.t<m.deadline&&m.result.t<i.terminal);
     }
   }else assert.equal(t.metrics.survival,null);
   for(const i of result.boardInnings){
     for(const x of i.researchActions)assert.ok(i.events.some(e=>e.kind==='action'&&e.at===x.at&&e.team===x.team&&e.actionId===x.actionId));
     assert.ok(i.mainNotices.every(n=>n.tick<i.events.at(-1).at&&n.attributes.length===0));
   }
   assert.ok(Number.isFinite(t.measurements.elapsedMs)&&t.measurements.elapsedMs>=0);
   summaries.push({encounter,id:t.id,kind:result.kind,reason:result.reason,...t.metrics,measurements:t.measurements});
 }
}
const run=createBoardMatch({...base,researchLoop});
const stop=run({...p.scenario,safetyAt:60}).result;
assert.equal(stop.kind,'review-required');assert.equal(stop.ledger.settlements.length,0);
assert.equal(stop.boardInnings[0].researchProposalTrace,null);
console.log('FIRST_59_INTEGRATED '+JSON.stringify(summaries));
