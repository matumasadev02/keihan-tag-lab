// Research-only baseline; not adopted rules.
import {readFileSync} from 'node:fs';
const input=JSON.parse(readFileSync(new URL('../../../data/keihan-3way/rail-edges.json',import.meta.url),'utf8'));
function mobility(edges){
 const route=(stops,grade)=>{let sum=0;for(let i=1;i<stops.length;i++){const a=edges.filter(e=>e.fromStationId===stops[i-1]&&e.toStationId===stops[i]&&e.grade===grade);if(!a.length)return null;const v=[...new Set(a.map(e=>e.travelMinutes))];if(v.length!==1)throw Error("ambiguous minutes");sum+=v[0];}return sum;};
 const examples=[
 {company:"jr",base:["jr_shinosaka","jr_suita","jr_ibaraki","jr_takatsuki"],bg:"local",fast:["jr_shinosaka","jr_takatsuki"],fg:"special_rapid"},
 {company:"hankyu",base:["hk_awaji","hk_minami_ibaraki","hk_ibarakishi"],bg:"local",fast:["hk_awaji","hk_ibarakishi"],fg:"express"},
 {company:"keihan",base:["kh_kyobashi","kh_noe","kh_moriguchishi"],bg:"local",fast:["kh_kyobashi","kh_moriguchishi"],fg:"semi_express"},
 {company:"keihan",base:["kh_yodoyabashi","kh_kitahama","kh_temmabashi"],bg:"local",fast:["kh_yodoyabashi","kh_kitahama","kh_temmabashi"],fg:"semi_express"},
 {company:"keihan",base:["kh_temmabashi","kh_kyobashi"],bg:"local",fast:["kh_temmabashi","kh_kyobashi"],fg:"express"}];
 const cost=(ref,actual)=>ref===null?null:Math.max(0,ref-actual);
 const rows=examples.map(x=>{const base=route(x.base,x.bg),fast=route(x.fast,x.fg);return {...x,baseMinutes:base,fastMinutes:fast,clippedSavings:cost(base,fast)};});
 const tests=[];
 const check=(n,v)=>{if(!v)throw Error(n);tests.push(n);};
 check("jr",rows[0].baseMinutes===18&&rows[0].fastMinutes===11);
 check("hankyu",rows[1].baseMinutes===12&&rows[1].fastMinutes===10);
 check("keihan",rows[2].baseMinutes===8&&rows[2].fastMinutes===5);
 check("no-local",rows[3].baseMinutes===null&&rows[3].clippedSavings===null);
 check("reversed",rows[4].baseMinutes===3&&rows[4].fastMinutes===4&&rows[4].clippedSavings===0);
 check("3-5-vs-4",cost(3,4)===0&&cost(5,4)===1&&cost(4,4)===0);
 check("split-nonadditive",cost(3+5,4+2)===2&&cost(3,4)+cost(5,2)===3);
 check("waiting-reversal",cost(5,3)===2&&cost(5+0,3+4)===0);
 return {tests,rows,split:{whole:2,perEdge:3},reference:{shortest:0,mean:0,slowest:1}};
}
console.log(JSON.stringify(mobility(input),null,2));
