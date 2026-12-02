import {readFileSync} from "node:fs";
import {runParameterSensitivity} from "./solve.mjs";
const ref=JSON.parse(readFileSync(new URL("../scoring-incentive-isolation/results.json",import.meta.url),"utf8"));
const axis=process.argv[2]??"baseline",tie=process.argv[3]??"wait";
console.log(JSON.stringify(runParameterSensitivity(ref,axis,tie),null,2));
