// Fixed development contrast. A denied encounter removes the capture gate.
import {isDeepStrictEqual as same} from 'node:util';
import {pathToFileURL} from 'node:url';
import {createBoardMatch} from '../../engine/phase4-baseline/board-match.mjs';
import {planGroups,settingsForCondition} from './phase5-b-pilot.mjs';
import {compareOrdinary,startPairs} from './ordinary-public-positive-pairs.mjs';

export function inspectNotice(board,trace,inning,config){
  const proposal=board.researchProposalTrace?.proposal;
  const tick=board.start+config.noticeOffset;
  if(!board.researchProposalTrace||board.researchProposalTrace.at!==config.issueOffset||
     board.records.length||trace.terminalEvent.kind!=='cap'||trace.terminalEvent.at<=tick||
     trace.inning!==board.inning||inning.inning!==board.inning||
     !same(trace.mainNotices,board.mainNotices)||!same(trace.generatedMissionRows,[]))
    throw Error('incomplete or unexpected contrast');
  if(proposal===null){
    if(!same([board.mainNotices,trace.generatedNotices,inning.main],[[],[],[]]))throw Error('empty slot leaked');
    return 'empty';
  }
  const deadline=board.start+config.deadlineOffset;
  const expected={recipients:board.hunters,tick,publicPhase:'running',safetyNotice:null,
    main:{id:'m1',kind:'research-visit',condition:'visit '+proposal.stationIds.join(' or '),deadline},
    status:'pending',attributes:[]};
  if(!same(trace.generatedNotices,[{inning:board.inning,verified:true,kind:'continuity',through:tick,receipt:tick}])||
     !same(board.mainNotices,[expected]))throw Error('pending frame mismatch');
  if(!same(inning.main,[{id:'m1',start:board.start+config.issueOffset,deadline,phase:'ended',
    result:{status:'failed',t:deadline,cause:'natural-deadline',attribution:'undetermined'}}]))
    throw Error('unexpected settlement');
  return 'pending';
}

export function runPair(teamCount,index,empty){
  if(![2,3].includes(teamCount)||![0,1].includes(index)||typeof empty!=='boolean')throw Error('fixed scope');
  const g=planGroups().find(x=>x.teamCount===teamCount&&x.profile==='reference'&&x.seed===100054);
  const settings=settingsForCondition(g,{catalogueMode:'expanded',hunterMode:'baseline'});
  const starts=startPairs(settings)[index];
  const researchLoop={...settings.researchLoop,initialStations:starts,
    ...(empty?{catalogueMode:'fixed',templates:[]}:{})};
  const arms=starts.map(runner=>createBoardMatch({...settings,researchLoop,starts:{...settings.starts,runner}})({
    teamCount,seed:g.seed,encounter:'denied',researchControls:g.controls,h4Trace:true,visitVerified:false}));
  const [a,b]=arms;
  if(!same(a.manifest.sourceHashes,b.manifest.sourceHashes))throw Error('board mismatch');
  for(const {result:r,h4Trace} of arms){
    if(r.kind!=='normal'||[r.boardInnings,r.innings,h4Trace].some(xs=>xs.length!==teamCount)||
       (empty&&r.ledger.appliedEffects.length))throw Error('incomplete match or unexpected effect');
  }
  const rows=a.result.boardInnings.map((board,j)=>{
    const {status}=compareOrdinary(board,b.result.boardInnings[j]);
    for(const {result:r} of arms){
      const row=r.boardInnings[j],hunters=[..."ABC"].slice(0,teamCount).filter(t=>t!==row.runner);
      if(!same(row.hunters,hunters)||hunters.length!==teamCount-1)throw Error("unexpected recipients");
    }
    const frames=arms.map(({result:r,h4Trace})=>inspectNotice(r.boardInnings[j],h4Trace[j],r.innings[j],researchLoop));
    if(empty&&frames.some(x=>x!=='empty'))throw Error('unexpected issuance');
    if(status==='distinct-observed-issued'||status==='distinct-observed-null'){
      if(!same(board.mainNotices,b.result.boardInnings[j].mainNotices))throw Error('notice difference');
    }
    return {status,frames};
  });
  return {teamCount,index,empty,rows,seed:g.seed,finalLocked:true,authorization:false,decision:'hold'};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [teams,index,empty]=process.argv.slice(2);
  if(!['true','false'].includes(empty))throw Error('expected empty flag');
  console.log(JSON.stringify(runPair(Number(teams),Number(index),empty==='true')));
}
