import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {integrate} from "./integrate.mjs";
const root=new URL("../../",import.meta.url),dir=new URL("./",import.meta.url);
const read=p=>JSON.parse(readFileSync(p,"utf8"));
const manifest=read(new URL("full-board-inputs.json",dir));
for(const [path,expected] of Object.entries(manifest.blobs)){
 const raw=readFileSync(new URL(path,root));
 const bytes=Buffer.from(raw.toString("utf8").replace(/\r\n/g,"\n"),"utf8");
 const actual=createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex");
 if(actual!==expected)throw Error("blob mismatch: "+path);
}
const result=integrate(read(new URL("data/keihan-3way/stations.json",root)).map(s=>s.id),manifest.recordNames.map(name=>read(new URL(name,dir))));
const expected=read(new URL("full-board-summary.json",dir));
if(JSON.stringify(result)!==JSON.stringify(expected))throw Error("full-board summary mismatch");
console.log(JSON.stringify(result,null,2));
