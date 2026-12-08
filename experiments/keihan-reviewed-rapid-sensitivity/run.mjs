import {readFileSync} from "node:fs";
import {loadGraph} from "../../scripts/validate-graph.mjs";
import {compare} from "./compare.mjs";
const read=p=>JSON.parse(readFileSync(new URL(p,import.meta.url),"utf8"));
console.log(JSON.stringify(compare(loadGraph(),read("../../data/keihan-3way/hankyu-service-patterns.json"),read("../base-mobility-candidates.json"),read("../keihan-timetable-evidence/rapid-express-provisional.json"),read("../keihan-timetable-evidence/rapid-express-reviewed-evidence.json")),null,2));
