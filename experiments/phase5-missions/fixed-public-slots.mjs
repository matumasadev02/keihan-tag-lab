// Offline four-station fixture. Scheduled proposals are NOT issuance or notices.
import {generateFixtureMission} from './m1-public-pipeline.mjs';
const int=n=>Number.isSafeInteger(n)&&n>=0;
export function runPublicSlots({board,cap,firstAt,period,window,seed,initialStations,history,pois,templates,waitSeconds=1,maxStates=10000}){
 if(![cap,firstAt,period,window,seed].every(int)||!period||!window||window>period||seed>0xffffffff||cap>120||!Array.isArray(history))throw new TypeError('slot fixture');
 for(const h of history)if(!int(h?.publishedAt)||!int(h?.observedAt)||h.observedAt>h.publishedAt)throw new TypeError('history clock');
 const outputs=[],internal=[];
 for(let at=firstAt,slot=0;at<cap;at+=period,slot++){
   if(at+window>=cap)break; // match existing fixture deadline strictly before cap
   const r=generateFixtureMission({board,at,deadline:at+window,cap,slot,seed,initialStations,
     history:history.filter(h=>h.publishedAt<=at),pois,templates,waitSeconds,maxStates});
   seed=r.nextSeed;outputs.push(r.publicOutput);internal.push({slot,status:r.internalStatus});
 }
 return {nextSeed:seed,outputs,internal};
}
