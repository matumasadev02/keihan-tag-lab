// Offline controls only. The issuer and its verified flag are synthetic assumptions.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {isDeepStrictEqual as same} from 'node:util';
import {project} from './h4-region.mjs';
import {auditSource} from './h4-evidence-replay.mjs';
import {planGroups} from './phase5-b-pilot.mjs';
import {validateRecord} from './phase5-b-evidence-dev.mjs';

const previousHash='ccb9303fa3556203720e8078033996c86384c35b470bba018c9841bd95a83693';
const issuer='synthetic-clock';

// Only the issuer sees locally generated reports. A pending report withholds
// confirmation without stopping play. The receipt-only control deliberately lies.
function issue(scope,slot,reports,blind=false){
  if(reports.some(e=>(blind?e.receipt:e.at)<=slot))return [];
  return [{...scope,issuer,verified:true,through:slot,receivedAt:slot,continuing:true}];
}

// One instance per inning, called on the synthetic clock after same-tick stops.
// Slots and observations are already validated public frames from the pinned run.
export function channel({match,inning,runner},slots){
  let next=0,halted=false;
  return function publish({at,frame,proofs=[],safety=false,eligibleStop=false,cap=false}){
    halted ||= safety||eligibleStop||cap;
    if(halted||next>=slots.length||at<slots[next])return null;
    assert.equal(at,slots[next]);
    assert.equal(frame.slot,at);
    assert.equal(frame.teamId,runner);
    next++;
    const received=proofs.filter(p=>p?.issuer===issuer&&p.verified===true&&
      p.match===match&&p.inning===inning&&p.runner===runner&&p.through===at&&
      Number.isSafeInteger(p.receivedAt)&&p.receivedAt===at);
    const confirmed=received.length>0&&received.every(p=>p.continuing===true);
    const {slot,teamId,region,observedAt}=frame;
    return Object.freeze(project({slot,teamId,region,observedAt},'unknown',confirmed?received[0]:null,false));
  };
}

function checkInning(scope,b,i,prior){
  const slots=prior.slots.map(s=>s.slot);
  assert.equal(prior.inning,b.inning);
  assert.deepEqual(b.regionNotices.map(f=>f.slot),slots);
  const streams=Object.fromEntries(['instant','late','absent','replay','blind','alternate','claimOnly','pending','blank']
    .map(k=>[k,channel(scope,slots)]));
  const reports=b.events.filter(e=>e.kind==='synthetic-report');
  const stop=b.events.at(-1);
  const delayed=[];
  let last=[];
  const rows=b.regionNotices.map((frame,j)=>{
    const at=frame.slot;
    assert(at<stop.at);
    const proofs=issue(scope,at,reports);
    const denied=issue(scope,at,[{at,receipt:at+1}]);
    delayed.push(...proofs.map(p=>({...p,receivedAt:at+1})));
    const send=(key,records,observation=frame)=>{
      const out=streams[key]({at,frame:observation,proofs:records});
      assert.equal(out.slot,at);
      // One immutable public frame shared by all hunters. No per-team inputs.
      return out;
    };
    const instant=send('instant',proofs,{...frame,privateDestination:'first',claim:false});
    const late=send('late',delayed.filter(p=>p.receivedAt<=at));
    const absent=send('absent',[]);
    const replay=send('replay',last);
    const blind=send('blind',issue(scope,at,reports,true));
    last=proofs;
    // Vary private fields at the same authorization boundary. Never send them onward.
    const alternate=send('alternate',proofs,{...frame,privateDestination:'other',claim:true});
    const claimOnly=send('claimOnly',proofs,{...frame,privateDestination:'first',claim:true});
    const pending=send('pending',denied);
    const loss=absent;
    const blank=send('blank',issue(scope,at,[]),{...frame,region:null,observedAt:null});
    assert.deepEqual(instant,alternate);
    assert.deepEqual(instant,claimOnly);
    const unknown={slot:at,teamId:b.runner,region:null,observedAt:null};
    for(const output of [pending,loss,blank,late,absent,replay])assert.deepEqual(output,unknown);
    const prev=prior.slots[j].outputs.unknown;
    const kind=f=>f.region===null?'unknown':'known';
    assert.equal(kind(instant),prev.immediate);
    assert.equal(kind(blind),prev.blind);
    assert.equal(kind(late),prev.delayed);
    const capture=i.reason==='capture'&&at===i.terminal;
    if(capture)assert.deepEqual(instant,unknown);
    assert.deepEqual(blind,frame);
    return {slot:at,capture,instant,late,absent,replay,blind,
      privateDifference:!same(instant,alternate)||!same(instant,claimOnly),reasonDifference:!same(pending,loss)||!same(loss,blank),
      confirmationDifference:!same(blind,pending)};
  });
  return {inning:b.inning,rows};
}

function pinned(file,digest){
  const bytes=readFileSync(file);
  assert.equal(createHash('sha256').update(bytes).digest('hex'),digest);
  return JSON.parse(bytes);
}
function run(dir,previous){
  const auditOrigin=auditSource();
  const prior=pinned(previous,previousHash);
  const receipt=pinned(join(dir,'receipt.json'),prior.receiptHash);
  const cases=[];
  for(const g of planGroups()){
    const input=pinned(join(dir,'records',g.id+'.json'),receipt.rawHashes[g.id]);
    const record=validateRecord(input,g.id,prior.source);
    for(const {condition,match} of record.cases){
      const old=prior.cases[cases.length];
      assert.equal(old.id,g.id);
      assert.deepEqual(old.condition,condition);
      const innings=match.result.boardInnings.map((b,j)=>{
        const scope={match:g.id+'/'+condition.catalogueMode+'/'+condition.hunterMode,inning:b.inning,runner:b.runner};
        return checkInning(scope,b,match.result.innings[j],old.innings[j]);
      });
      cases.push({id:g.id,condition,innings});
    }
  }
  const innings=cases.flatMap(c=>c.innings),rows=innings.flatMap(i=>i.rows);
  assert.deepEqual([cases.length,innings.length,rows.length],[256,640,7359]);
  assert.equal(rows.filter(r=>r.capture&&r.blind.region!==null).length,2);
  return {schema:'h4-unknown-dev-v1',auditOrigin,previousHash,cases,decision:'hold',authorization:false,finalLocked:true};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{
    assert.equal(process.argv.length,4);
    console.log(JSON.stringify(run(...process.argv.slice(2))));
  }catch{
    console.error('Development check failed. Discard output.');
    process.exitCode=1;
  }
}
