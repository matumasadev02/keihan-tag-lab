"use strict";
const $=id=>document.getElementById(id);
const NS="http://www.w3.org/2000/svg";
let stations=new Map();
function svg(tag,attrs,text){
  const node=document.createElementNS(NS,tag);
  for(const [k,v] of Object.entries(attrs))node.setAttribute(k,String(v));
  if(text!==undefined)node.textContent=text;
  return node;
}
async function get(url){
  const response=await fetch(url,{cache:"no-store"});
  const data=await response.json();
  if(!response.ok)throw new Error(data.error||"検索失敗");
  return data;
}
function detail(row){$("detail").textContent=JSON.stringify(row,null,2);}
function draw(station,radius,rows){
  const plot=$("plot");
  const results=$("results");
  plot.replaceChildren();
  results.replaceChildren();
  $("detail").textContent="候補を選択してください。";
  const center=280, scale=245/radius, R=6371008.8, rad=Math.PI/180;
  plot.append(svg("circle",{cx:center,cy:center,r:245,fill:"none",stroke:"#648589","stroke-dasharray":"5 5"}));
  plot.append(svg("line",{x1:25,y1:center,x2:535,y2:center,stroke:"#ced9d7"}));
  plot.append(svg("line",{x1:center,y1:25,x2:center,y2:535,stroke:"#ced9d7"}));
  plot.append(svg("circle",{cx:center,cy:center,r:7,fill:"#2563eb"}));
  plot.append(svg("text",{x:center+10,y:center-10,fill:"#243242","font-size":12},station.name));
  plot.append(svg("text",{x:525,y:20,fill:"#243242","font-size":12},"N ↑"));
  for(const row of rows){
    const g=row.geometry;
    if(!g||!Number.isFinite(g.lon)||!Number.isFinite(g.lat))continue;
    const x=center+R*(g.lon-station.lng)*rad*Math.cos(station.lat*rad)*scale;
    const y=center-R*(g.lat-station.lat)*rad*scale;
    const name=row.name||row.wikidataQid||row.osmType+" "+row.osmId;
    const dot=svg("circle",{cx:x,cy:y,r:4,fill:"#0f766e",stroke:"white","stroke-width":1});
    dot.append(svg("title",{},name));
    dot.addEventListener("click",()=>detail(row));
    plot.append(dot);
    const button=document.createElement("button");
    button.type="button";
    button.textContent=name+" — "+Math.round(g.straightLineDistanceM)+" m";
    button.addEventListener("click",()=>detail(row));
    results.append(button);
  }
}
async function run(){
  $("submit").disabled=true;
  $("status").textContent="検索中";
  $("plot").replaceChildren();
  $("results").replaceChildren();
  $("detail").textContent="候補を選択してください。";
  const station=stations.get($("station").value);
  const radius=Number($("radius").value);
  try{
    const params=new URLSearchParams({station:station.id,radius:String(radius),limit:$("limit").value,
      keyword:$("keyword").value,tag:$("tag").value});
    const data=await get("/api/near?"+params.toString());
    draw(station,radius,data.results);
    $("status").textContent=data.totalMatches+"件中 "+data.returned+"件を表示（直線距離・点のみ）";
  }catch(e){$("status").textContent=e.message;}
  finally{$("submit").disabled=false;}
}
$("query").addEventListener("submit",e=>{e.preventDefault();if(!$("submit").disabled)run();});
(async()=>{
  try{
    const data=await get("/api/stations");
    stations=new Map(data.stations.map(s=>[s.id,s]));
    for(const s of data.stations){
      const option=document.createElement("option");
      option.value=s.id;option.textContent=s.name;
      $("station").append(option);
    }
    $("station").value="jr_kyoto";
    $("submit").disabled=false;
    $("status").textContent="検索条件を指定してください。";
  }catch(e){$("status").textContent=e.message;}
})();