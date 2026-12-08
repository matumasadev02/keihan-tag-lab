import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {loadGraph} from "../../scripts/validate-graph.mjs";
import {sensitivity} from "./hk64-sensitivity.mjs";
const root=new URL("../../",import.meta.url),read=p=>JSON.parse(readFileSync(p,"utf8"));
if(process.argv.length!==2)throw Error("usage: node experiments/physical-stop-refinement/verify-hk64.mjs");
const saved=read(new URL("hk64-sensitivity.json",import.meta.url));
for(const [path,expected] of Object.entries(saved.sourceBlobs)){
 const bytes=Buffer.from(readFileSync(new URL(path,root),"utf8").replace(/\r\n/g,"\n"),"utf8");
 if(createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex")!==expected)throw Error("blob mismatch "+path);
}
const actual=sensitivity(loadGraph(),read(new URL("data/keihan-3way/hankyu-service-patterns.json",root)),read(new URL("experiments/base-mobility-candidates.json",root)),read(new URL("sample.json",import.meta.url)));
if(JSON.stringify(actual)!==JSON.stringify(saved.result))throw Error("HK64 sensitivity mismatch");
console.log(JSON.stringify({status:"HK64 sensitivity reproduced",result:actual},null,2));
