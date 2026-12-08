import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {loadGraph} from "../../scripts/validate-graph.mjs";
import {audit} from "./audit.mjs";
const root=new URL("../../",import.meta.url),read=p=>JSON.parse(readFileSync(p,"utf8"));
const saved=read(new URL("summary.json",import.meta.url));
for(const [path,expected] of Object.entries(saved.sourceBlobs)){
 const bytes=Buffer.from(readFileSync(new URL(path,root),"utf8").replace(/\r\n/g,"\n"),"utf8");
 if(createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex")!==expected)throw Error("blob mismatch "+path);
}
const actual=audit(loadGraph(),read(new URL("data/keihan-3way/hankyu-service-patterns.json",root)));
if(JSON.stringify(actual)!==JSON.stringify(saved.summary))throw Error("audit mismatch");
console.log(JSON.stringify({status:"projection audit reproduced",...actual},null,2));
