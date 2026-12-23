import assert from 'node:assert/strict';
import test from 'node:test';
import {inspectNotice,runPair} from './private-notice-pairs.mjs';

const config={issueOffset:1,deadlineOffset:601,noticeOffset:661};
function fixture(){
  const notice={recipients:['B'],tick:661,publicPhase:'running',safetyNotice:null,
    main:{id:'m1',kind:'research-visit',condition:'visit x',deadline:601},status:'pending',attributes:[]};
  const board={start:0,inning:'i1',hunters:['B'],records:[],mainNotices:[notice],
    researchProposalTrace:{at:1,proposal:{stationIds:['x']}}};
  const trace={inning:'i1',terminalEvent:{kind:'cap',at:1800},mainNotices:board.mainNotices,
    generatedMissionRows:[],generatedNotices:[{inning:'i1',verified:true,kind:'continuity',through:661,receipt:661}]};
  const inning={inning:'i1',main:[{id:'m1',start:1,deadline:601,phase:'ended',
    result:{status:'failed',t:601,cause:'natural-deadline',attribution:'undetermined'}}]};
  return [board,trace,inning,config];
}
test('pending is distinct from failure, omitted frame, delayed continuity and unapproved fields',()=>{
  assert.equal(inspectNotice(...fixture()),'pending');
  for(const patch of [{status:'failed'},{tick:662},{attributes:['station-zone']},{privateReason:'empty'},{recipients:['A']}]){
    const args=fixture();
    Object.assign(args[0].mainNotices[0],patch);
    assert.throws(()=>inspectNotice(...args),/pending/);
  }
  const args=fixture();
  args[1].generatedNotices[0].receipt++;
  assert.throws(()=>inspectNotice(...args),/pending/);
  args[1].generatedNotices[0].receipt--;
  args[0].mainNotices.pop();
  assert.throws(()=>inspectNotice(...args),/pending/);
});
test('empty slot cannot notify or impose a duty',()=>{
  const args=fixture();
  args[0].researchProposalTrace.proposal=null;
  args[1].generatedNotices=[];
  assert.throws(()=>inspectNotice(...args),/empty/);
  args[0].mainNotices.pop();
  assert.throws(()=>inspectNotice(...args),/empty/);
  args[2].main=[];
  assert.equal(inspectNotice(...args),'empty');
  assert.throws(()=>runPair(2,2,true),/fixed scope/);
});
