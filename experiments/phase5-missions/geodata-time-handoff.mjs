// Fixed real-data negative control and explicitly synthetic positive control.
// Not a live game, no real POI is promoted to a confirmed candidate.
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,realpathSync} from 'node:fs';
import {resolve,isAbsolute,dirname} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';
import {performance} from 'node:perf_hooks';
import {collectGeodataCandidates} from './geodata-internal-catalogue.mjs';
import {compilePoiTimes,checkPoiTimePolicy} from './poi-time-policy.mjs';
import {profiles,settingsFor} from '../phase5-design/long-balance.mjs';
const HEAD='affa6c44a540aa38b25bf12dc0275075f5c9b422';
const SNAPSHOT='ca3b824d41090dbff222faf29c60d4cbf5d9990335354172b244e94d7e794bee';
const FILES={'confirmed-only':'62c847368c3af2ca47b952b90e79a080e8ef0885df265d1efd088b6c95ae636d',
 'adjacent-hint-research-only':'6d8a3930f6e87d91d21a18b81f60c7bc9e1d24b7318b2088822e7e12f62c57b3'};
const SNAPSHOT_FILE='436a2ca50134eb201d1ae2747e9f546dae05f08c085e17631cf9751d631d76fd';
const STATIONS=['jr_kyoto','jr_takatsuki'];
const sha=raw=>createHash('sha256').update(raw).digest('hex');

export function unknownTimes(catalogue){
 if(catalogue?.missionEligible!==false||catalogue.publicProposal!==null||
    !Array.isArray(catalogue.candidates))throw new TypeError('research catalogue required');
 return catalogue.candidates.map(c=>{
   if(c.confirmed!==false||c.missionEligible!==false||!Array.isArray(c.stationAssociations)||
      c.stationAssociations.some(a=>a.routeStatus!=='unknown-connection'||a.distanceM!==null||a.assumedWalkSeconds!==null||a.missionEligible!==false))
      throw new TypeError('fixed unknown-only control');
   return {candidateId:c.candidateId,confirmed:false,missionEligible:false,
     associations:c.stationAssociations.map(a=>({stationId:a.stationId,status:'unknown',times:null,missionEligible:false}))};
 });
}
export function fixture(){
 return STATIONS.map((stationId,i)=>({candidateId:'synthetic-control:'+i,confirmed:false,missionEligible:false,
   associations:[{stationId,status:'explicit-research-assumption',assumptionId:'synthetic-control-v1',
     times:{exitSeconds:15,outboundSeconds:30,dwellSeconds:30,returnSeconds:30,reentrySeconds:15},missionEligible:false}]}));
}
export function run(reports,snapshot){
 const rows=[];
 for(const teamCount of [2,3]){
   const settings=settingsFor(profiles.find(p=>p.id==='reference'),'public-greedy',teamCount);
   const board=settings.board,stationIds=[...board.competitionStations];
   const common={board,at:0,start:0,cap:settings.clock.T,deadline:300,initialStations:STATIONS,
     history:[],waitSeconds:settings.clock.waitSeconds,maxStates:10000,maxSets:10000};
   for(const [condition,report] of Object.entries(reports)){
     const catalogue=collectGeodataCandidates({report,stationIds,expectedSnapshotId:SNAPSHOT,expectedInputSha256:snapshot.inputSha256});
     if(catalogue.candidates.length!==45||catalogue.untestedMatches!==44||catalogue.status!=='incomplete-research-catalogue')
       throw new Error('fixed candidate count mismatch');
     const candidates=unknownTimes(catalogue);
     const begin=performance.now(),result=checkPoiTimePolicy({...common,candidates});
     if(result.kind!=='no-time-qualified-candidate'||result.publicProposal!==null||result.missionEligible!==false)
       throw new Error('unknown-data guard failed');
     rows.push({teamCount,condition,candidateCount:candidates.length,untestedMatches:44,result,elapsedMs:performance.now()-begin});
   }
   const candidates=fixture();
   for(const [condition,deadline] of [['synthetic-ample-time',300],['synthetic-short-time',30]]){
     const begin=performance.now(),result=checkPoiTimePolicy({...common,deadline,candidates});
     if(result.publicProposal!==null||result.missionEligible!==false||
        condition==='synthetic-short-time'&&result.kind==='feasible-under-assumptions')
       throw new Error('synthetic time guard failed');
     rows.push({teamCount,condition,candidateCount:candidates.length,result,elapsedMs:performance.now()-begin});
   }
 }
 return rows;
}
function checked(path,expected){
 if(!isAbsolute(path)||realpathSync(path)!==path)throw new Error('absolute nonsymlink input required');
 const raw=readFileSync(path);
 if(sha(raw)!==expected)throw new Error('fixed input hash mismatch');
 return JSON.parse(raw);
}
function main(){
 if(process.argv.length!==4)throw new Error('usage: node geodata-time-handoff.mjs ABSOLUTE_INPUT_DIR ABSOLUTE_NEW_OUTPUT.json');
 const dir=process.argv[2],out=process.argv[3],repo=fileURLToPath(new URL('../../',import.meta.url));
 if(!isAbsolute(dir)||realpathSync(dir)!==dir||!isAbsolute(out)||resolve(out)!==out||realpathSync(dirname(out))!==dirname(out)||
    out===dir||out.startsWith(dir+'/')||out.startsWith(repo))throw new Error('separate output required');
 const git=(...args)=>execFileSync('git',args,{cwd:repo,encoding:'utf8'}).trim();
 if(git('status','--porcelain'))throw new Error('clean checkout required');
 const head=git('rev-parse','HEAD');
 git('merge-base','--is-ancestor',HEAD,head);
 const snapshot=checked(resolve(dir,'snapshot.json'),SNAPSHOT_FILE);
 const reports=Object.fromEntries(Object.entries(FILES).map(([policy,digest])=>{
    const r=checked(resolve(dir,policy+'-result.json'),digest);
    if(r.head!==HEAD||r.query.route.startPolicy!==policy||r.snapshotId!==SNAPSHOT)throw new Error('fixed report scope');
    return [policy,r];
 }));
 if(snapshot.snapshotId!==SNAPSHOT||sha(JSON.stringify(Object.fromEntries(Object.entries(snapshot.inputSha256).sort())))!==SNAPSHOT)throw new Error('snapshot digest mismatch');
 const rows=run(reports,snapshot);
 for(const [policy,digest] of Object.entries(FILES))checked(resolve(dir,policy+'-result.json'),digest);
 checked(resolve(dir,'snapshot.json'),SNAPSHOT_FILE);
 if(git('rev-parse','HEAD')!==head||git('status','--porcelain'))throw new Error('checkout changed');
 const report={schema:'phase5-geodata-time-handoff-v1',head,inputSha256:{snapshot:SNAPSHOT_FILE,...FILES},
   snapshotId:SNAPSHOT,stationCount:59,initialPublicStations:STATIONS,rows,missionEligible:false,publicProposal:null,
   limitations:['2/3 team configuration checks, not simulated matches or team interactions',
     'real reports are unknown-only; synthetic controls are not actual POIs',
     'no live issuance, secret-state comparison or final evaluation']};
 writeFileSync(out,JSON.stringify(report,null,2)+'\n',{flag:'wx'});
 console.log(JSON.stringify(rows.map(({teamCount,condition,result})=>({teamCount,condition,kind:result.kind}))));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main();
