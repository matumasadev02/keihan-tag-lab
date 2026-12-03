import {load} from "./load.mjs";
console.log(JSON.stringify(load(process.argv[2]??"basic"),null,2));
