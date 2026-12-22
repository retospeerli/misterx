// All exports run locally in a static browser. The map is rendered once and
// reused verbatim as a PDF Form for tiles and individual mission windows.
import {worldToPaper,capsuleBounds,capsuleDistance,renumber,MODES,dist} from './core.mjs?v=2.3.0';
import {boardScene,exportSVG} from './render.mjs?v=2.3.0';
import {renderPDF,renderDocument,textWidth} from './pdf.mjs?v=2.3.0';
const INK='#132E39',TEAL='#177D80',CREAM='#FFFDF0',PALE='#E7F1EE';
const RECT=(x,y,w,h,fill,stroke,sw=.25)=>({type:'rect',x,y,w,h,fill,stroke,sw});
const TEXT=(x,y,value,size=3.3,opts={})=>({type:'text',x,y,value,size,fill:INK,...opts});
const LINE=(points,stroke=INK,sw=.25,dash)=>({type:'line',points,stroke,sw,dash});
const circ=(x,y,r,fill,stroke,sw=.25)=>({type:'circle',x,y,r,fill,stroke,sw});
const page=(w=210,h=297)=>({layout:{w,h},items:[]});
const centered=(x,y,t,size,opts={})=>TEXT(x,y,t,size,{align:'center',...opts});
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
const asset=name=>new URL('./assets/'+name,import.meta.url);
async function bytes(name){const r=await fetch(asset(name));if(!r.ok)throw Error('Spielmaterial fehlt: '+name);return new Uint8Array(await r.arrayBuffer())}
const normalized=t=>t.trim().toLocaleLowerCase('de-CH');
// Existing projects contain two independent name layers: station names and
// manually placed text. Link matching names first, then nearby custom labels.
// Free labels with no clear neighboring field stay purely cartographic.
export function missionTargets(p){
 renumber(p);const nodes=p.nodes.map(n=>({n,p:worldToPaper(n.coord,p.frame)})),byId=new Map(nodes.map(x=>[x.n.id,x])),linked=new Map(),unmatched=[];
 for(const l of p.labels||[]){
  if(!l.text?.trim()||l.missionNodeId===0)continue;
  let hit=byId.get(l.missionNodeId);
  if(!hit&&l.missionNodeId==null){const q=worldToPaper(l.coord,p.frame),d=x=>capsuleDistance(q,x.p,x.n);
   const same=nodes.filter(x=>x.n.name?.trim()&&normalized(x.n.name)===normalized(l.text)).sort((a,b)=>d(a)-d(b));
   if(same.length)hit=same[0];else{
    const near=nodes.map(x=>({x,d:d(x)})).sort((a,b)=>a.d-b.d);
    if(near[0]?.d<=32&&(near.length===1||near[1].d-near[0].d>=2))hit=near[0].x;
   }
  }
  if(hit){const prev=linked.get(hit.n.id);if(!prev||l.missionNodeId===hit.n.id)linked.set(hit.n.id,l)}
  else unmatched.push(l.text);
 }
 const targets=nodes.map(({n,p})=>({id:n.id,number:n.number,name:(linked.get(n.id)?.text||n.name||'').trim(),center:p,node:n,labelId:linked.get(n.id)?.id})).filter(t=>t.name).sort((a,b)=>a.number-b.number);
 return {targets,unmatched,linked};
}
export function tilePlan(w,h,margin=5,overlap=8){
 if(!Number.isFinite(margin)||margin<5||margin>20)throw Error('Druckrand 5–20 mm wählen.');
 if(overlap<0||overlap>15)throw Error('Überlappung 0–15 mm wählen.');
 const gutter=3,plan=(pw,ph)=>{const aw=pw-2*(margin+gutter),ah=ph-2*(margin+gutter),dx=aw-overlap,dy=ah-overlap,cols=Math.max(1,Math.ceil((w-overlap)/dx-1e-10)),rows=Math.max(1,Math.ceil((h-overlap)/dy-1e-10)),tiles=[];
  for(let row=0;row<rows;row++)for(let col=0;col<cols;col++){const x=col*dx,y=row*dy,tw=Math.min(aw,w-x),th=Math.min(ah,h-y),cw=col===cols-1?tw:dx,ch=row===rows-1?th:dy;tiles.push({row,col,x,y,tw,th,cw,ch})}
  return {pw,ph,rows,cols,tiles,margin,overlap,gutter}
 };
 const a=plan(420,297),b=plan(297,420);return a.tiles.length<=b.tiles.length?a:b
}
export async function tiledPDF(board,plan){
 const {pw,ph,margin,gutter,tiles,cols,rows}=plan,m=margin+gutter,pages=tiles.map(t=>{
  const p=page(pw,ph),a=p.items,x=m,y=m,{tw,th,cw,ch}=t;
  a.push({type:'board',src:[t.x,t.y,tw,th],dest:[x,y,tw,th]});
  // Cut at the inner boundary, not at the end of overlap. Marks lie outside the map.
  const cross=(u,v)=>{a.push(LINE([[u-1,v],[u+1,v]],INK,.18),LINE([[u,v-1],[u,v+1]],INK,.18))};
  for(const u of [x,x+cw]){cross(u,y-1.5);cross(u,y+th+1.5)}
  for(const v of [y,y+ch]){cross(x-1.5,v);cross(x+tw+1.5,v)}
  a.push(centered(pw/2,margin+2.2,`A3 · Reihe ${t.row+1}/${rows} · Spalte ${t.col+1}/${cols} · 100 % · Rand ${margin} mm`,1.9));
  return p
 });return renderDocument(pages,{board})
}
function linesFor(text,max,size,bold=false){const out=[];let cur='';for(const word of String(text).split(/\s+/)){if(!word)continue;if(cur&&textWidth(cur+' '+word,size,bold)>max){out.push(cur);cur=''}if(textWidth(word,size,bold)>max){let part='';for(const c of word){if(part&&textWidth(part+c,size,bold)>max){out.push(part);part=''}part+=c}cur=part}else cur+=(cur?' ':'')+word}if(cur)out.push(cur);return out}
function heading(p,title,sub){p.items.push(RECT(0,0,210,28,INK),TEXT(11,13,title,6,{bold:true,fill:'#FFFFFF'}),TEXT(11,21,sub,3.2,{fill:'#D1E8E1'}))}
function cardGrid(p,x0,y0,w,h,cols,rows){for(let i=0;i<=cols;i++)p.items.push(LINE([[x0+i*w,y0-2],[x0+i*w,y0+rows*h+2]],'#859B98',.16,[1,1]));for(let i=0;i<=rows;i++)p.items.push(LINE([[x0-2,y0+i*h],[x0+cols*w+2,y0+i*h]],'#859B98',.16,[1,1]))}
export async function missionPDF(board,targets){
 const images={Detective:{width:650,height:894,bytes:await bytes('detective.jpg')},Back:{width:1000,height:905,bytes:await bytes('back.jpg')}},pages=[];
 const w=63,h=57,x0=10.5,y0=47,cols=3,rows=4,capacity=12;
 for(let start=0;start<targets.length;start+=capacity){
  const front=page(),back=page(),chunk=targets.slice(start,start+capacity);heading(front,'SEEFAHNDUNG – MISSIONSKARTEN','Je eine geheime Karte aus jedem Gebiet ziehen.');heading(back,'SEEFAHNDUNG – MISSIONSKARTEN','Rückseite · an der langen Kante wenden');
  front.items.push(TEXT(10.5,36,'Kartenausschnitte: © swisstopo · BAV · © OpenStreetMap-Mitwirkende',2.5));
  for(let i=0;i<chunk.length;i++){
   const t=chunk[i],col=i%3,row=Math.floor(i/3),x=x0+col*w,y=y0+row*h,a=front.items;
   a.push(RECT(x,y,w,h,PALE),RECT(x+2,y+2,w-4,5,t.zoneColor||TEAL),centered(x+w/2,y+5.7,t.zone?'GEBIET '+t.zone.toUpperCase():'GEHEIMER AUFTRAG',2.6,{bold:true,fill:'#FFFFFF'}));
   a.push({type:'image',key:'Detective',x:x+.5,y:y+19.8,w:24,h:24*894/650});
   // Speech balloon, including original board crop, field number and name.
   a.push({type:'polygon',rings:[[[x+24,y+30],[x+19,y+39],[x+24,y+36]]],fill:CREAM},LINE([[x+24,y+30],[x+19,y+39],[x+24,y+36]],INK,.55),
   {type:'roundrect',x:x+23,y:y+10,w:38,h:44,r:3.3,fill:CREAM,stroke:INK,sw:.55},{type:'polygon',rings:[[[x+23.5,y+30.5],[x+19.5,y+38.6],[x+23.5,y+35.7]]],fill:CREAM},circ(x+29,y+16.5,4.3,t.zoneColor||TEAL),centered(x+29,y+17.9,String(t.number),4.2,{bold:true,fill:'#FFFFFF'}));
   let fs=3.65,ls=linesFor(t.name,25,fs,true);while(ls.length>3&&fs>1.35){fs-=.15;ls=linesFor(t.name,25,fs,true)}
   ls.forEach((l,j)=>a.push(TEXT(x+35,y+14.5+j*Math.min(3.35,fs+0.25),l,fs,{bold:true})));
   const dw=33,dh=29,mx=x+25.5,my=y+23;
   const bb=capsuleBounds(t.center,t.node),ratio=dw/dh;
   let sw=Math.min(board.layout.w,Math.max(53,bb[2]-bb[0]+8)),sh=Math.min(board.layout.h,Math.max(45,bb[3]-bb[1]+8));
   // A small board may be narrower than the intended crop; the shared scene
   // remains clipped to its original extent, never stretches or invents map.
   const scale=Math.min(dw/sw,dh/sh),cw=sw*scale,ch=sh*scale;
   const sx=clamp(t.center[0]-sw/2,0,board.layout.w-sw),sy=clamp(t.center[1]-sh/2,0,board.layout.h-sh);
   a.push({type:'board',src:[sx,sy,sw,sh],dest:[mx+(dw-cw)/2,my+(dh-ch)/2,cw,ch]},RECT(mx+(dw-cw)/2,my+(dh-ch)/2,cw,ch,null,'#59787C',.23));
   // Long-edge duplex reverses columns; even partially populated sheets align.
   back.items.push({type:'image',key:'Back',x:x0+(2-col)*w,y,w,h});
  }
  cardGrid(front,x0,y0,w,h,cols,rows);cardGrid(back,x0,y0,w,h,cols,rows);pages.push(front,back)
 }
 if(!pages.length){const p=page();heading(p,'SEEFAHNDUNG – MISSIONSKARTEN','Noch keine benannten Spielfelder');pages.push(p)}
 return renderDocument(pages,{board,images})
}
function section(p,y,title,paragraphs){const a=p.items;a.push(TEXT(11,y,title,4.5,{bold:true,fill:TEAL}));y+=6;for(const t of paragraphs){for(const l of linesFor(t,187,3.45)){a.push(TEXT(11,y,l,3.45));y+=4.6}y+=2}return y+3}
// Choose the geographic axis of greatest target spread, then split the
// ordered destinations in thirds. Every zone contains a mission if possible.
// Boundaries use a stable coordinate ordering, with field IDs as a tie breaker.
export function gameZones(p,targets){
 const source=targets.length>=3?targets.map(t=>({id:t.id,p:t.center})):p.nodes.map(n=>({id:n.id,p:worldToPaper(n.coord,p.frame)})),span=source.length?Math.max(...source.map(q=>q.p[0]))-Math.min(...source.map(q=>q.p[0])):0,vertical=source.length?Math.max(...source.map(q=>q.p[1]))-Math.min(...source.map(q=>q.p[1])):0,axis=span>vertical?0:1;
 const cmp=(a,b)=>a.p[axis]-b.p[axis]||a.p[1-axis]-b.p[1-axis]||a.id-b.id;
 source.sort(cmp);const j1=Math.floor(source.length/3),j2=Math.floor(2*source.length/3),cuts=[source[j1],source[j2]];
 const names=axis===0?['West','Mitte','Ost']:['Nord','Mitte','Süd'],colors=['#126D91','#087F72','#9B6828'],zones=names.map((name,i)=>({name,color:colors[i],nodes:[]}));
 for(const n of p.nodes){const q={id:n.id,p:worldToPaper(n.coord,p.frame)},i=!cuts[0]?0:cmp(q,cuts[0])<0?0:!cuts[1]||cmp(q,cuts[1])<0?1:2;zones[i].nodes.push(n.number)}
 for(const z of zones)z.nodes.sort((a,b)=>a-b);
 for(const t of targets){const z=zones.find(z=>z.nodes.includes(t.number));if(z){t.zone=z.name;t.zoneColor=z.color}}
 return zones
}
export async function rulesPDF(project,count,zones){
 const pages=[],p=page();heading(p,'SEEFAHNDUNG – MISSION DREI','2–4 Spielende · 1 Agent · 3 Fahndungsfiguren · 18 Runden');
 let y=section(p,39,'1 · Vorbereitung',[`Legt das Spielfeld mit ${project.nodes.length} Feldern, die Fahrtickets, ${count} Missionskarten und das Agentenprotokoll bereit. Eine Person ist der Agent, die anderen steuern gemeinsam drei Fahndungsfiguren.`,'Die Crew wählt drei verschiedene Startfelder. Der Agent zieht geheim je eine Missionskarte aus jedem der drei Gebietsstapel und wählt ein freies Startfeld, möglichst kein Missionsziel. Der Start gilt nicht als Besuch. Die genauen Ziele bleiben geheim.']);
 y=section(p,y,'2 · Fahrtickets',['Agent: 8 E-Bike, 5 Bus, 4 Bahn, 3 Schiff, 4 Black Tickets. Pro Fahndungsfigur: 10 E-Bike, 6 Bus, 4 Bahn, 3 Schiff.','Jede Figur hat ihren eigenen Ticketvorrat. Die Crew legt verbrauchte Tickets ab. Agententickets bleiben in zeitlicher Reihenfolge als öffentliche Spur liegen. Reservekarten werden nicht benötigt.']);
 y=section(p,y,'3 · Siegerbedingungen',['Agent: Alle drei Missionsfelder wurden durch eine gültige Fahrt besucht und im Protokoll festgehalten. Nach dem letzten Fahndungszug der 18. Runde ist er weiterhin frei. Dann zeigt er Missionskarten und Protokoll.','Crew: Ein Ermittler erreicht das Feld des Agenten, oder der Agent kann nicht mehr legal fahren bzw. erreicht seine drei Ziele bis zum Spielende nicht.']);
 if(count<3)p.items.push(TEXT(11,y+3,'ACHTUNG: Mindestens drei benannte Spielfelder sind für Mission Drei nötig.',3.5,{bold:true,fill:'#AA2222'}));
 pages.push(p);const q=page();heading(q,'SPIELABLAUF','Der Agent bleibt unsichtbar.');
 y=section(q,39,'4 · Eine Spielrunde',['Der Agent fährt zuerst: Er wählt eine gezeichnete Verbindung, gibt ein Ticket ab und notiert Start, Ziel sowie Verkehrsmittel geheim. Er darf nicht auf einem besetzten Fahndungsfeld ankommen.','Erreicht er ein Missionsfeld, trägt er die Runde im Protokoll ein. Die Reihenfolge ist frei.','Nach dem Agentenzug in Runde 4, 8, 12 und 16 gibt er nur sein aktuelles Kartengebiet ('+zones.map(z=>z.name).join(', ')+') bekannt, auch mit Black Ticket. Die Feldnummer bleibt geheim.','Danach fahren die drei Fahndungsfiguren in beliebiger Reihenfolge je einmal und geben je ein Ticket ab. Stehenbleiben nur, wenn keine gültige Fahrt möglich ist. Zwei Fahndungsfiguren dürfen nie dasselbe Feld besetzen. Treffen sie den Agenten, gewinnen sie sofort.']);
 y=section(q,y,'5 · Verkehrsmittel',['Gelb: E-Bike. Grün: Bus. Rot: Bahn. Blau: Schiff. Nur der Agent darf mit Black Ticket eine normale Verbindung verdeckt oder eine schwarze gestrichelte Spezialverbindung benutzen, auf Land, Bahn oder Wasser.','Eine Fahrt führt genau zu einem mit der gewählten Linie verbundenen Feld. Kreuzungen sind keine Umsteigepunkte; nicht bediente Zwischenfelder sind keine Halte. Keine Abkürzungen ohne gezeichnete Verbindung.']);
 pages.push(q);
 let r=page();heading(r,'GEBIETSHINWEISE','Für die Runden 4, 8, 12 und 16 · automatisch aus diesem Spielfeld');
 y=39;for(const zone of zones){r.items.push(TEXT(11,y,zone.name,4.5,{bold:true,fill:TEAL}));y+=7;const ls=linesFor(zone.nodes.join(', ')||'Keine Felder',185,3.6);for(const line of ls){if(y>280){pages.push(r);r=page();heading(r,'GEBIETSHINWEISE','Fortsetzung · '+zone.name);y=39}r.items.push(TEXT(11,y,line,3.6));y+=5}y+=6}
 pages.push(r);return renderDocument(pages)
}
export async function protocolPDF(){
 const p=page();heading(p,'GEHEIMES AGENTENPROTOKOLL','Nicht der Fahndungscrew zeigen.');
 const a=p.items;a.push(TEXT(11,39,'Startfeld: __________',3.8,{bold:true}));
 for(let i=0;i<3;i++)a.push(TEXT(11,49+i*9,`Mission ${i+1}: Feld __________   Ort _____________________________   Runde ______`,3.5));
 const widths=[17,28,28,42,65],headers=['Runde','Start','Ziel','Ticket / Netz','Mission / Hinweis'],x=11,y=83,rh=9;let xx=x;for(let j=0;j<widths.length;j++){a.push(RECT(xx,y,widths[j],8,TEAL),TEXT(xx+2,y+5.5,headers[j],2.9,{fill:'#FFFFFF',bold:true}));xx+=widths[j]}
 for(let i=0;i<18;i++){let xx=x;for(let j=0;j<widths.length;j++){a.push(RECT(xx,y+8+i*rh,widths[j],rh,[4,8,12,16].includes(i+1)?'#E7F1EE':'#FFFFFF','#78918F',.2));if(j===0)a.push(centered(xx+widths[j]/2,y+14+i*rh,String(i+1),3.6,{bold:true}));xx+=widths[j]}}
 a.push(TEXT(11,265,'Grüne Zeilen: Gebiet nennen, nicht die genaue Feldnummer.',3.4));return renderPDF(p)
}
export async function markersPDF(){const p=page();heading(p,'FAHNDUNGSFIGUREN','Optionale Papiermarker · ausschneiden und auf Karton kleben');for(let i=0;i<3;i++){const x=32+i*44,y=53,c=['#187D81','#A44531','#594B85'][i];p.items.push(circ(x,y,5.5,c,INK,.25),centered(x,y+1.6,String(i+1),4.4,{bold:true,fill:'#FFFFFF'}))}return renderPDF(p)}
// ZIP (store, no server, no CDN). All PDF streams are already compressed.
const CRC=Uint32Array.from({length:256},(_,i)=>{for(let j=0;j<8;j++)i=(i&1)?0xedb88320^(i>>>1):i>>>1;return i>>>0});
function crc32(a){let c=0xffffffff;for(const b of a)c=CRC[(c^b)&255]^(c>>>8);return(c^0xffffffff)>>>0}
export async function zipFiles(files){const parts=[],central=[],enc=new TextEncoder,write=(len)=>{const a=new Uint8Array(len),v=new DataView(a.buffer);return {a,u16:(i,x)=>v.setUint16(i,x,true),u32:(i,x)=>v.setUint32(i,x,true)}};let offset=0,cl=0;
 for(const [name,content] of files){const filename=enc.encode(name),data=typeof content==='string'?enc.encode(content):content instanceof Uint8Array?content:new Uint8Array(await content.arrayBuffer()),crc=crc32(data),l=write(30),c=write(46);
  l.u32(0,0x04034b50);l.u16(4,20);l.u16(6,0x800);l.u16(12,33);l.u32(14,crc);l.u32(18,data.length);l.u32(22,data.length);l.u16(26,filename.length);
  c.u32(0,0x02014b50);c.u16(4,20);c.u16(6,20);c.u16(8,0x800);c.u16(14,33);c.u32(16,crc);c.u32(20,data.length);c.u32(24,data.length);c.u16(28,filename.length);c.u32(42,offset);
  parts.push(l.a,filename,data);central.push(c.a,filename);offset+=30+filename.length+data.length;cl+=46+filename.length
 }
 const e=write(22);e.u32(0,0x06054b50);e.u16(8,files.length);e.u16(10,files.length);e.u32(12,cl);e.u32(16,offset);return new Blob([...parts,...central,e.a],{type:'application/zip'})
}
export async function gamePackage(project,{tiles=true,margin=5,svg=true,onProgress=()=>{}}={}){
 const p=structuredClone(project),{targets,unmatched}=missionTargets(p),zones=gameZones(p,targets);
 // Named targets become visible on this export irrespective of the old
 // station-name toggle. Manual text associated with a field is not duplicated.
 for(const t of targets){const n=p.nodes.find(n=>n.id===t.id);n.name=t.name}
 p.settings.showNames=true;
 const linkedIds=new Map(targets.filter(t=>t.labelId).map(t=>[t.labelId,t.id]));
 p.labels=(p.labels||[]).map(l=>linkedIds.has(l.id)?{...l,missionNodeId:linkedIds.get(l.id)}:l);
 p.settings.missionPrint=true;
 onProgress('Einheitliche Vektorkarte wird aufgebaut …');const board=await boardScene(p),files=[['01_Spielbrett/Spielfeld-Original.pdf',await renderPDF(board)]];
 if(svg){onProgress('Vektor-SVG wird erstellt …');files.push(['01_Spielbrett/Spielfeld-Original.svg',await exportSVG(p)])}
 let plan=null;if(tiles){plan=tilePlan(board.layout.w,board.layout.h,margin,8);onProgress(`A3-Druckbogen (${plan.tiles.length} Seiten) …`);files.push(['01_Spielbrett/Spielfeld-A3-Teilblaetter.pdf',await tiledPDF(board,plan)])}
 onProgress(`${targets.length} Missionskarten mit Original-Kartenausschnitten …`);
 files.push(['02_Spielkarten/Missionskarten-Duplex.pdf',await missionPDF(board,[...targets].sort((a,b)=>zones.findIndex(z=>z.name===a.zone)-zones.findIndex(z=>z.name===b.zone)||a.number-b.number))],['02_Spielkarten/Fahrtickets-Duplex.pdf',await bytes('Fahrtickets.pdf')],['03_Spielregeln/Spielregeln.pdf',await rulesPDF(p,targets.length,zones)],['03_Spielregeln/Agentenprotokoll.pdf',await protocolPDF()],['03_Spielregeln/Fahndungsfiguren-Papiermarker.pdf',await markersPDF()],['04_Grafik/Spiellogo.png',await bytes('Spiellogo.png')],['04_Grafik/Kartenrueckseite.png',await bytes('Kartenrueckseite.png')],['05_Projekt/Karte.seefahndung.json',JSON.stringify(project,null,2)],['05_Projekt/Missionsziele.json',JSON.stringify(targets.map(({id,number,name,zone})=>({id,number,name,zone})),null,2)]);
 const notes=[`SEEFAHNDUNG – ${project.title}`,`Druck: ${p.frame.width} × ${p.frame.height} mm · 1:${p.frame.scale}`,`${targets.length} Missionskarten. Alle Karten wurden aus diesem Projekt erstellt. Fahrtickets: unveränderter Satz mit 105 Tickets.`,'A4-Karten doppelseitig, lange Kante, 100 %. Originalkarte und A3-Blätter immer 100 % / tatsächliche Grösse, niemals an Papierformat anpassen.',plan?`A3: ${plan.rows} Reihen × ${plan.cols} Spalten (${plan.tiles.length} Seiten), ${plan.pw} × ${plan.ph} mm. ${margin} mm Druckrand und 8 mm Überlappung. Reihe/Spalte auf jedem Blatt. Linken und oberen weissen Rand entlang der Marken abschneiden. Rechts und unten die 8 mm Kartenüberlappung stehen lassen und unter das nächste Blatt kleben; nur am äusseren Kartenrand ganz abschneiden. Die Marken zeigen die eigentliche Kachelgrenze. Bei grösserem nicht bedruckbarem Rand erneut exportieren.`:'A3-Teilblätter nicht gewählt.',unmatched.length?'Nicht automatisch zugeordnete freie Ortsnamen: '+unmatched.join(', '):'',targets.length<3?'WARNUNG: Mindestens drei Missionsziele erforderlich.':'',board.labelLayout?.hidden?.length?'Hinweis: Einige freie Ortsnamen konnten nicht kollisionsfrei platziert werden.':'',board.labelLayout?.hiddenStations?.length?'Nicht kollisionsfrei platzierbare Stationsnamen: '+board.labelLayout.hiddenStations.map(id=>p.nodes.find(n=>n.id===id)?.name||id).join(', '):'','Kartendaten: © swisstopo · BAV · © OpenStreetMap-Mitwirkende.'];
 files.push(['00_Druckanleitung.txt',notes.filter(Boolean).join('\n\n')]);onProgress('ZIP-Gesamtpaket wird erstellt …');return zipFiles(files)
}
