import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {candidateBoundary,providerChecksum,fileHashes,validateSourceUrl} from './acquire-local.mjs';
const stations=JSON.parse(readFileSync(new URL('../../data/keihan-3way/stations.json',import.meta.url)));
const b=candidateBoundary(stations);
assert.equal(b.properties.stationCount,59);
const [[w,s],,[e,n]]=b.geometry.coordinates[0];
assert.ok(stations.every(x=>w<x.lng&&x.lng<e&&s<x.lat&&x.lat<n));
assert.deepEqual(candidateBoundary([...stations].reverse()),b);
assert.throws(()=>candidateBoundary(stations.slice(1)));
assert.throws(()=>candidateBoundary(stations,0));
const hash='d41d8cd98f00b204e9800998ecf8427e';
assert.equal(providerChecksum(hash+'  kansai-latest.osm.pbf\n','kansai-latest.osm.pbf'),hash);
assert.throws(()=>providerChecksum(hash+'  other.pbf','kansai-latest.osm.pbf'));
assert.throws(()=>validateSourceUrl('https://example.com/kansai-latest.osm.pbf'));
assert.equal(validateSourceUrl('https://download.geofabrik.de/asia/japan/kansai-latest.osm.pbf'),'https://download.geofabrik.de/asia/japan/kansai-latest.osm.pbf');
const d=mkdtempSync(join(tmpdir(),'geodata-acquire-test-'));
try{
 const p=join(d,'empty');writeFileSync(p,'');
 assert.deepEqual(await fileHashes(p),{bytes:0,sha256:'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',providerMd5:hash});
}finally{rmSync(d,{recursive:true,force:true});}
console.log('Offline local acquisition helper tests passed; no network or Osmium executed');
