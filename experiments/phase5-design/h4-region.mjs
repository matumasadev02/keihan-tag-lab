// Private development evidence only. Never change engine inputs in the saved matches.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {isDeepStrictEqual as same} from 'node:util';
import {createBoardMatch} from '../../engine/phase4-baseline/board-match.mjs';
import {createBoardActions} from '../../engine/phase4-baseline/board-actions.mjs';
import {createP02} from '../../engine/phase4-baseline/p02-policy.mjs';
import {validateResearchLoop,createResearchInning,researchHunterChoice} from '../../engine/phase4-baseline/research-loop.mjs';
import {auditSource} from './h4-evidence-replay.mjs';
import {planGroups,settingsForCondition} from './phase5-b-pilot.mjs';
import {validateRecord} from './phase5-b-evidence-dev.mjs';

const receiptHash='bae0a4d3f17195e090acc584ced5ab33f1b610adffca9a856a8871f7016f2064';
const commit='eb678bf4718881d94224481a00a013c99fbf4501';
const modes=['current','unknown','omit'];

// Confirmation belongs to this inning and publisher. Only the frame is public.
export function project(frame,mode,confirmation,stopped){
  assert(modes.includes(mode));
  if(stopped)return null;
  const {slot,teamId}=frame;
  if(mode==='current'||(confirmation?.verified===true&&confirmation.through===slot&&
    Number.isSafeInteger(confirmation.receivedAt)&&confirmation.receivedAt===slot))return {...frame};
  return mode==='omit'?null:{slot,teamId,region:null,observedAt:null};
}

export function tally(b,i){
  const stop=b.events.at(-1).at;
  assert.equal(i.terminal,b.start+i.L);
  assert.equal(stop,i.terminal+Number(i.reason==='capture'));
  const actions=b.events.filter(e=>e.kind==='action');
  assert(actions.every(e=>e.at>=b.start&&e.at<stop));
  const excluded=actions.filter(e=>e.at>=i.terminal);
  const costs=b.researchActions.filter(e=>e.predictionAudit.required);
  return {executed:actions.length,effective:actions.length-excluded.length,
    ...Object.fromEntries(['waiting','walking','on-train'].map(mode=>[mode,excluded.filter(e=>e.position.mode===mode).length])),
    forecasts:costs.length,lateForecasts:costs.filter(e=>e.at>=i.terminal).length};
}

export function compareSlots(b,i,offsets){
  const stop=b.events.at(-1).at;
  assert.deepEqual(b.regionNotices.map(f=>f.slot),offsets.map(x=>x+b.start).filter(at=>at<stop));
  const rows=[];
  let previous=null;
  for(const frame of b.regionNotices){
    const slot=frame.slot;
    const proof={verified:true,through:slot,receivedAt:slot};
    const local=b.events.some(e=>e.at<=slot&&e.kind==='synthetic-report');
    const row={slot,previousKnown:previous?.region!=null,outputs:{}};
    for(const mode of modes){
      const confirmed=project(frame,mode,proof,false);
      const missing=project(frame,mode,null,false);
      const immediate=local?missing:confirmed;
      const classify=f=>!f?'omit':f.region===null?'unknown':'known';
      row.outputs[mode]={blind:classify(confirmed),immediate:classify(immediate),
        delayed:classify(missing),changed:!same(confirmed,missing)};
    }
    row.capture=i.reason==='capture'&&slot===i.terminal;
    rows.push(row);
    previous=frame;
  }
  return rows;
}

function probe(group,condition,match,settings){
  settings.researchLoop.predictionAuditMode=true;
  const {h4Trace,...plain}=createBoardMatch(settings)({teamCount:group.teamCount,seed:group.seed,
    researchControls:group.controls,encounter:'verified',h4Trace:true});
  assert(same(JSON.parse(JSON.stringify(plain)),match));
  const actions=createBoardActions(settings.board);
  const p02=createP02(settings.board.input,settings.regionConfig.regions);
  const base=validateResearchLoop({...settings,mainMission:null,mainNoticeOffsets:null});
  const results=[];
  for(const [j,t] of h4Trace.entries()){
    const {start,cap,inning,runner}=t;
    const seen=new Set();
    for(const d of t.decisions){
      if(d.team===runner)continue;
      const history=t.regionNotices.slice(0,d.regionPrefix);
      const latest=history.at(-1);
      if(!latest||latest.slot<=start+settings.researchLoop.issueOffset)continue;
      const key=JSON.stringify([d.team,latest.slot]);
      if(seen.has(key))continue;
      seen.add(key);
      assert.deepEqual(d.input.regionNotices,[latest]);
      const {at,context}=d, position=d.input.ownPosition;
      const options=actions.candidates({position,context,at,start,cap,waitSeconds:settings.clock.waitSeconds});
      const estimates=options.map(({hint,readyAt})=>({actionId:hint.actionId,stationId:hint.destination??position.stationId,readyAt}));
      assert.deepEqual(estimates.map(e=>e.actionId),d.legalIds);
      const choices={};
      for(const mode of modes){
        const frames=history.slice(0,-1);
        const output=project(latest,mode,null,false);
        if(output)frames.push(output);
        const baseline=p02.choose({...d.input,regionNotices:frames.slice(-1)},estimates,d.rngBefore);
        const choice=condition.hunterMode==='baseline'?baseline:researchHunterChoice({
          research:createResearchInning(base,start,match.result.boardInnings[j].hunters),
          inning,runner,start,at,frames,teamId:d.team,ownStation:position.stationId,context,
          seed:d.rngBefore,baseline,legalIds:d.legalIds});
        assert(d.legalIds.includes(choice.actionId));
        assert.equal(choice.rng,d.rngAfter);
        choices[mode]=choice.actionId;
      }
      assert.equal(choices.current,d.actionId);
      results.push({inning,team:d.team,at,slot:latest.slot,choices});
    }
  }
  return results;
}

function readPinned(path,hash){
  const bytes=readFileSync(path);
  assert.equal(createHash('sha256').update(bytes).digest('hex'),hash);
  return JSON.parse(bytes);
}
function run(dir){
  const auditOrigin=auditSource(),source={...auditOrigin,commit};
  const {rawHashes}=readPinned(join(dir,'receipt.json'),receiptHash);
  const cases=[];
  for(const g of planGroups()){
    const record=validateRecord(readPinned(join(dir,'records',g.id+'.json'),rawHashes[g.id]),g.id,source);
    for(const {condition,match} of record.cases){
      const settings=settingsForCondition(g,condition);
      const innings=match.result.boardInnings.map((b,j)=>{
        const i=match.result.innings[j];
        return {inning:i.inning,actions:tally(b,i),slots:compareSlots(b,i,settings.regionConfig.publicationOffsets)};
      });
      const decisions=g.profile==='frequent'&&g.seed===100054?probe(g,condition,match,settings):null;
      cases.push({id:g.id,condition,innings,decisions});
    }
  }
  assert.equal(cases.length,256);
  assert.equal(cases.filter(c=>c.decisions).length,8);
  return {schema:'h4-region-dev-v1',auditOrigin,source,receiptHash,cases,decision:'hold',authorization:false,finalLocked:true};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{
    assert.equal(process.argv.length,3);
    console.log(JSON.stringify(run(process.argv[2])));
  }catch{
    console.error('Development comparison failed. Discard output.');
    process.exitCode=1;
  }
}
