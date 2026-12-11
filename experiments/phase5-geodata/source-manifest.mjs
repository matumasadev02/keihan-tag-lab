// Offline preparatory fixture, not a downloader. A manifest pins bytes,
// source time, license, tool versions and extraction boundary before use.
import {createHash} from 'node:crypto';
const sha=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const md5=x=>typeof x==='string'&&/^[a-f0-9]{32}$/.test(x);
const str=x=>typeof x==='string'&&x.trim().length>0;
const date=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString()===x.replace('Z','.000Z');
export function validateSourceManifest(m){
 if(!m||m.schema!=='phase5-geodata-source-v1'||m.region!=='kansai'||m.license!=='ODbL-1.0'||
    !str(m.sourceUrl)||!/^https:\/\/download\.geofabrik\.de\/asia\/japan\/(?:kansai\/)?kansai-(?:latest|\d{6})\.osm\.pbf$/.test(m.sourceUrl)||
    m.checksumUrl!==m.sourceUrl+'.md5'||!sha(m.sha256)||!md5(m.providerMd5)||
    !Number.isSafeInteger(m.bytes)||m.bytes<=0||!date(m.retrievedAt)||!date(m.dataAt)||
    Date.parse(m.dataAt)>Date.parse(m.retrievedAt)||!sha(m.boundarySha256)||!str(m.osmiumVersion))
   throw new TypeError('invalid fixed source manifest');
 return true;
}
export function verifySourceBytes(m,bytes,boundaryBytes){
 validateSourceManifest(m);
 if(!Buffer.isBuffer(bytes)||!Buffer.isBuffer(boundaryBytes))throw new TypeError('fixture bytes');
 const digest=(algo,data)=>createHash(algo).update(data).digest('hex');
 if(bytes.length!==m.bytes||digest('sha256',bytes)!==m.sha256||digest('md5',bytes)!==m.providerMd5||
    digest('sha256',boundaryBytes)!==m.boundarySha256)throw Error('source or boundary mismatch');
 return true;
}
// Arguments only. Execution requires a reviewed boundary and a verified
// immutable local source. Never shell-interpolate these argument arrays.
export function extractionArguments(m,{source,boundary,regional,filtered}){
 validateSourceManifest(m);
 const paths=[source,boundary,regional,filtered];
 if(paths.some(p=>!str(p)||p.startsWith('-')||p.includes('\0'))||new Set(paths).size!==4)
   throw new TypeError('distinct local file paths required');
 return [
  ['osmium','extract','--strategy=smart','--polygon',boundary,'--output',regional,source],
  ['osmium','tags-filter','--output',filtered,regional,'nwr/highway','nwr/railway','nwr/entrance','nwr/tourism','nwr/historic','nwr/amenity','nwr/leisure','nwr/artwork_type','nwr/wikidata','r/type=restriction','r/type=multipolygon']
 ];
}
