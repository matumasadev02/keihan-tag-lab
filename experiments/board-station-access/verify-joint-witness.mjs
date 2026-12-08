import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {certifyJointWitness} from "./joint-witness.mjs";
const root=new URL("../../",import.meta.url),dir=new URL("./",import.meta.url);
const summary=JSON.parse(readFileSync(new URL("joint-witness-summary.json",dir),"utf8"));
const records=["rhk","all"].map(name=>{
 const path="experiments/board-station-access/degree2-"+name+".json";
 const bytes=Buffer.from(readFileSync(new URL(path,root),"utf8").replace(/\r\n/g,"\n"),"utf8");
 if(createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex")!==summary.reportBlobs[path])throw Error("report blob mismatch "+path);
 return JSON.parse(bytes.toString("utf8"));
});
const result=records.map(r=>certifyJointWitness(r,summary.candidates));
if(JSON.stringify(result)!==JSON.stringify(summary.results))throw Error("joint certificate mismatch");
console.log(JSON.stringify({status:"joint witness summary reproduced",results:result},null,2));
