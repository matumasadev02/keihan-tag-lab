// Adapt the validated development evidence index to the existing pilot analyzer.
// The derived hashes are for the in-memory rows only, never raw file evidence.
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {plan,groupSchema,collectionSchema} from './phase5-b-batch.mjs';
import {collectDevelopment} from './phase5-b-evidence-dev.mjs';
import {analyze} from './phase5-b-statistics.mjs';

export function fromIndex(index){
 const {origin,missing,entries}=index;
 const records=entries.map(e=>({schema:groupSchema,origin,group:plan.find(g=>g.id===e.id),rows:e.summaries}));
 const fileHashes=Object.fromEntries(records.map(r=>[r.group.id,
   createHash('sha256').update(JSON.stringify(r)+'\n').digest('hex')]));
 return analyze({schema:collectionSchema,finalLocked:true,expectedGroups:64,expectedMatches:256,
   records,fileHashes,missing,origin});
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const [directory,...extra]=process.argv.slice(2);
 if(!directory||extra.length)throw Error('development directory required');
 const index=collectDevelopment(directory);
 console.log(JSON.stringify({index,stats:fromIndex(index)}));
}
