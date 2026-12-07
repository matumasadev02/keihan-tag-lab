import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {aggregateSlices} from "./aggregate.mjs";
const args=process.argv.slice(2),requireComplete=args[0]==="--complete";
if(requireComplete)args.shift();
if(!args.length)throw Error("usage: node aggregate-cli.mjs [--complete] SLICE.json...");
const stations=JSON.parse(readFileSync(new URL("../../data/keihan-3way/stations.json",import.meta.url),"utf8")).map(s=>s.id);
const files=args.map(path=>{const bytes=readFileSync(path);return {path,sha256:createHash("sha256").update(bytes).digest("hex"),report:JSON.parse(bytes.toString("utf8").replace(/^\uFEFF/,""))};});
console.log(JSON.stringify({status:"unadopted pooled slice evaluation",files:files.map(({path,sha256})=>({path,sha256})),...aggregateSlices(stations,files.map(x=>x.report),{requireComplete})},null,2));
