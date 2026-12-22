// All exports run locally in a static browser. The map is rendered once and
// reused verbatim as a PDF Form for tiles and individual mission windows.
import {worldToPaper,capsuleBounds,capsuleDistance,renumber,MODES,dist} from './core.mjs?v=2.4.3';
import {boardScene,exportSVG} from './render.mjs?v=2.4.3';
import {renderPDF,renderDocument,textWidth} from './pdf.mjs?v=2.4.3';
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
// Equal net panels and equal printed rectangles. Each seam has exactly the
// requested shared overlap, distributed between its two neighbouring panels.
export function tilePlan(w,h,margin=5,overlap=8){
 if(![w,h].every(v=>Number.isFinite(v)&&v>0))throw Error('Ungültige Spielfeldgrösse.');
 if(!Number.isFinite(margin)||margin<5||margin>20)throw Error('Druckrand 5–20 mm wählen.');
 if(!Number.isFinite(overlap)||overlap<0||overlap>15)throw Error('Überlappung 0–15 mm wählen.');
 const gutter=3;
 const axis=(length,capacity)=>{
  const count=Math.max(1,Math.ceil((length-overlap)/(capacity-overlap)-1e-10));
  const core=length/count,extra=overlap*(count-1)/count;
  const parts=Array.from({length:count},(_,i)=>{
   const before=i*overlap/count,after=(count-1-i)*overlap/count;
   return {start:i*core-before,size:core+extra,core,before,after};
  });
  return {count,core,parts};
 };
 const plan=(pw,ph)=>{
  const X=axis(w,pw-2*(margin+gutter)),Y=axis(h,ph-2*(margin+gutter)),cols=X.count,rows=Y.count,tiles=[];
  for(let row=0;row<rows;row++)for(let col=0;col<cols;col++){
   const u=X.parts[col],v=Y.parts[row];
   tiles.push({row,col,x:u.start,y:v.start,tw:u.size,th:v.size,cw:u.core,ch:v.core,left:u.before,right:u.after,top:v.before,bottom:v.after});
  }
  return {pw,ph,rows,cols,tiles,margin,overlap,gutter,coreWidth:X.core,coreHeight:Y.core};
 };
 const a=plan(420,297),b=plan(297,420);
 // Fewer sheets first; on a tie prefer the orientation matching the board.
 return a.tiles.length!==b.tiles.length?(a.tiles.length<b.tiles.length?a:b):(w>=h?a:b);
}
const panelMM=v=>String(Math.round(v*100)/100);
export async function tiledPDF(board,plan){
 const {pw,ph,margin,tiles,cols,rows}=plan,pages=tiles.map(t=>{
  const p=page(pw,ph),a=p.items,{tw,th,cw,ch,left,top}=t;
  // Every printed rectangle is the same size and centred on its A3 sheet.
  const x=(pw-tw)/2,y=(ph-th)/2,u=x+left,v=y+top;
  a.push({type:'board',src:[t.x,t.y,tw,th],dest:[x,y,tw,th]});
  // Marks refer to the exact net panel boundaries, never to the padding.
  // Keep the ink outside the map so separate cardboard panels meet cleanly.
  const cross=(cx,cy)=>{a.push(LINE([[cx-1,cy],[cx+1,cy]],INK,.18),LINE([[cx,cy-1],[cx,cy+1]],INK,.18))};
  for(const cx of [u,u+cw]){cross(cx,y-1.5);cross(cx,y+th+1.5)}
  for(const cy of [v,v+ch]){cross(x-1.5,cy);cross(x+tw+1.5,cy)}
  a.push(centered(pw/2,Math.max(margin+2.2,y-5),`A3 · Reihe ${t.row+1}/${rows} · Spalte ${t.col+1}/${cols} · Zuschnitt ${panelMM(cw)} × ${panelMM(ch)} mm · 100 %`,2.2,{bold:true}));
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
  const front=page(),back=page(),chunk=targets.slice(start,start+capacity);heading(front,'GROSSFAHNDUNG – MISSIONSKARTEN','Erst Startfelder auslosen, danach nach Gebieten sortieren.');heading(back,'GROSSFAHNDUNG – MISSIONSKARTEN','Rückseite · an der langen Kante wenden');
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
 if(!pages.length){const p=page();heading(p,'GROSSFAHNDUNG – MISSIONSKARTEN','Noch keine benannten Spielfelder');pages.push(p)}
 return renderDocument(pages,{board,images})
}
function section(p,y,title,paragraphs){const a=p.items;a.push(TEXT(11,y,title,4.9,{bold:true,fill:TEAL}));y+=7;for(const t of paragraphs){for(const l of linesFor(t,185,4)){a.push(TEXT(11,y,l,4));y+=5.6}y+=2.8}return y+4}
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
// Rules stay valid for both versions. A map-specific third page lists the
// actual numbered regions, so no previous municipality is hard-coded.
export function ticketPlan(project){
 const modes=['velo','bus','train','ship','black'],agent=[8,5,4,3,4],crew=[10,6,4,3,0],stock=[42,27,18,14,4],pageStock=[21,21,15,14,4],pairs=['1–2','5–6','7–8','9–10','9–10'];
 const counts=modes.slice(0,4).map(m=>project?project.edges.filter(e=>e.mode===m&&e.status==='ok').length:1);
 const best=counts.indexOf(Math.max(...counts)),adapted=!!project&&counts[best]>0&&counts.some(c=>c===0);
 if(adapted)for(let i=0;i<4;i++)if(!counts[i]){agent[best]+=agent[i];crew[best]+=crew[i];agent[i]=crew[i]=0}
 const extra=agent.map((a,i)=>({pages:pairs[i],copies:Math.max(0,Math.ceil((a+3*crew[i]-stock[i])/pageStock[i]))})).filter(e=>e.copies>0);
 return {agent,crew,adapted,extra,noPublic:!!project&&!counts.some(Boolean)}
}
export async function rulesPDF(project=null,count=null,zones=null,{missions=true}={}){
 const pages=[],p=page();heading(p,'GROSSFAHNDUNG – SPIELREGELN','2–4 Spielende · 1 Mr. X · 3 Fahndungsfiguren · 18 Runden');
 let y=section(p,36,'1 · Wählt die Spielvariante',[
 'A – Klassische Fahndung: Mr. X muss bis zum Ende der 18. Runde frei bleiben. Es gibt keine Aufträge.',
 'B – Drei Aufträge: Mr. X muss zusätzlich drei geheime Missionsorte besuchen. Dafür sind mindestens drei Missionskarten nötig.']);
 y=section(p,y,'2 · Legt das Spielmaterial bereit',[
 'Spielbrett, Fahrtickets, 4 Spielfiguren (Mr. X und 3 Fahnder), Zugprotokoll, Stift und gegebenenfalls Missionskarten. Schneidet den Geheimstreifen vom Protokoll ab. Eine Person ist Mr. X; alle anderen führen gemeinsam die drei Fahndungsfiguren.']);
 y=section(p,y,'3 · Lost die vier Startfelder aus',[
 'Mischt alle Missionskarten verdeckt zu einem einzigen Stapel. Zieht vier Karten verdeckt und ohne Zurücklegen: eine pro Fahndungsfigur und eine für Mr. X. Bei weniger als 4 Karten oder wenn keine Karten gedruckt sind, verwendet stattdessen identische gefaltete Zettel mit den Nummern der öffentlich erreichbaren Spielfelder.',
 'Die Fahnder zeigen ihre drei Karten und stellen ihre Figuren auf die gezogenen Felder. Mr. X notiert seine Startfeldnummer auf dem geheimen Abschnitt des Protokolls, ohne sie zu zeigen. Seine Figur bleibt neben dem Spielbrett. Der Start kostet kein Ticket.',
 'Legt danach alle gezogenen Karten verdeckt zurück. Mischt erneut, ohne Mr. Xs Karte zu verraten.']);
 y=section(p,y,'4 · Missionskarten ziehen (nur Variante B)',[
 'Sortiert jetzt alle Missionskarten nach den drei farbigen Gebieten. Mischt jeden Stapel einzeln verdeckt. Mr. X zieht geheim je eine Karte pro Gebiet und bewahrt die drei Karten verdeckt auf. Die Reihenfolge der Besuche ist frei. Auch falls eine Mission dem Startfeld entspricht: Erst eine spätere Ankunft durch eine gültige Fahrt zählt als Besuch.']);
 if(project && missions && count<3)p.items.push(TEXT(11,y+1,'HINWEIS: Für Variante B fehlen noch Missionsziele.',3.5,{bold:true,fill:'#AA2222'}));
 if(project&&!missions)p.items.push(TEXT(11,y+1,'Dieses Paket enthält keine Missionskarten: Nummernzettel zum Auslosen verwenden.',3.2,{bold:true,fill:TEAL}));
 pages.push(p);
 const q=page();heading(q,'TICKETS UND FAHRTEN','Vor der ersten Runde · gültige Fahrten und Ticketübergabe');
 let yy=36;
 q.items.push(TEXT(11,yy,'5 · Verteilt die Starttickets',4.9,{bold:true,fill:TEAL}));yy+=6;
 const tp=ticketPlan(project),columns=[48,27,27,27,27,30],rows=[['Rolle','E-Bike','Bus','Bahn','Schiff','Black'],['Mr. X',...tp.agent.map(String)],['Je Fahndungsfigur',...tp.crew.map(String)]];
 for(let r=0;r<rows.length;r++){let x=11;for(let c=0;c<columns.length;c++){const w=columns[c];q.items.push(RECT(x,yy+r*8,w,8,r===0?INK:r%2?PALE:'#FFFFFF','#B9D0CC',.2),TEXT(c?x+w/2:x+2,yy+r*8+5.5,rows[r][c],3.15,{align:c?'center':'left',bold:r===0,fill:r===0?'#FFFFFF':INK}));x+=w}}
 yy+=30;
 yy=section(q,yy,'Ticketvorrat und Nachschub',[
 tp.noPublic?'WARNUNG: Das Netz hat noch keine öffentlichen Verbindungen. Erst fertig zeichnen, dann spielen.':tp.adapted?'Die Tabelle ist an dieses Spielfeld angepasst: Starttickets für fehlende Verkehrsmittel wurden in das häufigste vorhandene öffentliche Verkehrsmittel umgetauscht.':'Fehlt auf eurer Karte ein Verkehrsmittel, tauscht dessen Starttickets in das häufigste vorhandene öffentliche Verkehrsmittel um.',
 ...(tp.extra.length?['Zusatzdruck aus Fahrtickets-Duplex.pdf: '+tp.extra.map(e=>'Seiten '+e.pages+' zusätzlich '+e.copies+'×').join('; ')+'. Doppelseitig, 100 %, lange Kante.']:[]),
 'Jeder Fahnder gibt nach seiner Fahrt sein benutztes Ticket direkt an Mr. X. Dieser darf es ab sofort für eine spätere Fahrt verwenden. Die Fahnder erhalten keinen Nachschub. Mr. Xs normale Tickets können sich dadurch im Spielverlauf vermehren.',
 'Nur Mr. X besitzt die 4 Black Tickets. Sie ersetzen ein normales Ticket oder erlauben eine Fahrt auf einer schwarz gestrichelten Verbindung. Ein Black Ticket verbirgt das Verkehrsmittel und wird nicht nachgefüllt.']);
 yy=section(q,yy,'6 · Was ist eine gültige Fahrt?',[
 'Eine Fahrt führt entlang einer vorhandenen Verbindung genau zum nächsten damit verbundenen Spielfeld. Pro Fahrt braucht ihr ein passendes Ticket. Gelb = E-Bike, Grün = Bus, Rot = Bahn, Blau = Schiff. Ein Wechsel ist nur an einem Spielfeld möglich. Bei mehreren Farben zwischen zwei Feldern genügt ein Ticket für eine der passenden Linien.',
 'Kreuzungen ohne Spielfeld und überfahrene Zwischenpunkte sind keine Halteorte. Es darf in beide Richtungen gefahren werden. Fahnder dürfen nicht auf ein Feld ziehen, das bereits ein anderer Fahnder besetzt. Mr. X darf nicht auf ein Feld der Fahnder ziehen.']);
 pages.push(q);
 const r=page();heading(r,'EINE RUNDE SPIELEN','Mr. X zieht zuerst · danach alle drei Fahnder');
 let z=section(r,36,'7 · Mr. X zieht verdeckt',[
 'Mr. X wählt eine gültige Fahrt und schreibt nur die Nummer des Zielfeldes in das nächste freie Rundenfeld seines Protokolls. Er hält das Blatt beim Schreiben verdeckt (z. B. hinter einem Sichtschutz oder unter dem Tisch).',
 'Er legt das passende Fahrticket mit der Vorderseite nach oben exakt über die notierte Nummer. Erst danach zeigt er das Protokoll. Die Fahnder sehen das Verkehrsmittel, aber nicht das Zielfeld. Auch ein benutztes Black Ticket bleibt auf dem Protokoll.',
 'Die Tickets bleiben bis zum Spielende auf ihren Feldern. Die nächste Fahrt beginnt immer an dem zuletzt notierten Zielfeld. In Variante B notiert Mr. X bei Ankunft an einem Missionsort die Runde auf seinem geheimen Abschnitt.']);
 // One actual-size ticket footprint and two steps show the cover mechanic.
 const dy=z-1, w=63,h=27,xx=16;
 r.items.push(RECT(xx,dy,w,h,'#FFFFFF','#9CB0B0',.35),centered(xx+w/2,dy+10,'Runde 2 – verdeckt',3.3,{bold:true}),centered(xx+w/2,dy+21,'42',6,{bold:true}),centered(94.5,dy+15,'ABDECKEN',3.05,{bold:true,fill:TEAL}),RECT(110,dy,w,h,'#FFF5B7','#B4A33B',.4),centered(141.5,dy+10,'E-BIKE',4.8,{bold:true}),centered(141.5,dy+20,'1 FAHRT',3.3,{bold:true}));
 r.items.push(centered(105,dy+34,'Nur die Ticketart bleibt sichtbar (schematisches Beispiel).',3.15));
 z=dy+43;
 z=section(r,z,'8 · Auftauchen in Runde 4, 8, 12 und 16',[
 'Direkt nach seinem jeweiligen Zug muss Mr. X seine Figur auf das soeben erreichte Spielfeld stellen, auch wenn er ein Black Ticket verwendet hat. Alle erfahren den genauen Standort. Die Figur bleibt während der drei Fahndungszüge stehen. Vor seinem nächsten Zug nimmt Mr. X sie wieder vom Spielbrett.']);
 z=section(r,z,'9 · Jetzt ziehen die Fahnder',[
 'Die drei Fahndungsfiguren fahren nacheinander in gemeinsam gewählter Reihenfolge genau einmal. Sie beraten sich und übergeben jedes benutzte Ticket direkt an Mr. X. Nur wenn keine gültige Fahrt möglich ist, bleibt eine Figur stehen.',
 'Sobald ein Fahnder Mr. Xs aktuelles Feld erreicht, muss Mr. X die Gefangennahme sofort zugeben – auch wenn seine Figur gerade nicht auf dem Spielbrett steht. Bei einer Gefangennahme endet das Spiel sofort. Andernfalls beginnt die nächste Runde, sobald alle drei Fahnder an der Reihe waren (bis und mit Runde 18).']);
 pages.push(r);
 const s=page();heading(s,'WANN ENDET DAS SPIEL?','Sieg, Niederlage und gemeinsame Kontrolle');
 let k=section(s,39,'10 · Die Fahnder gewinnen sofort',[
 'Ein Fahnder erreicht das aktuelle Spielfeld von Mr. X. Es genügt, dass einer der drei Fahnder dort ankommt; Mr. X muss sich sofort zu erkennen geben, unabhängig von der Enttarnungsrunde.',
 'Mr. X kann zu Beginn seines Zuges keine gültige Fahrt mehr machen (beispielsweise weil alle erreichbaren Felder besetzt sind oder ihm passende Tickets fehlen).']);
 k=section(s,k,'11 · Nach der 18. Runde',[
 'Mr. X macht seinen 18. Zug. Anschliessend dürfen alle drei Fahnder noch ihren letzten Zug ausführen. Erst wenn alle drei fertig sind, ist die Fahndung beendet.',
 'Variante A: Ist Mr. X noch frei, hat er gewonnen.',
 'Variante B: Mr. X gewinnt nur, wenn er noch frei ist UND alle drei Aufträge durch gültige Fahrten erfüllt hat. Fehlt mindestens ein Missionsbesuch, gewinnen die Fahnder, auch wenn sie ihn nicht gefangen haben.']);
 k=section(s,k,'12 · Kontrolliert den Spielverlauf',[
 'Mr. X zeigt den geheimen Start und die Missionskarten (Variante B). Hebt gemeinsam die Fahrtickets in Reihenfolge vom Protokoll ab. Vom Startfeld aus könnt ihr anhand der aufgeschriebenen Nummern und der jeweiligen Ticketart alle Fahrten rekonstruieren.',
 'Prüft, ob jede Verbindung vorhanden war und zum Ticket passte, die Auftauchfelder stimmten und bei Variante B alle drei Ziele tatsächlich erreicht wurden. Ein Black Ticket muss eine erlaubte normale oder schwarze Verbindung decken. Das Spiel lebt von Ehrlichkeit: keine Nummer nachträglich ändern.']);
 k=section(s,k,'Eure Geschichte',[
 'Wer wird gesucht und weshalb? Was ist an den drei Missionsorten passiert? Die gesuchte Person ist nicht automatisch der Bösewicht. Erfindet eure eigene Geschichte mit dem Schreibauftrag.']);
 pages.push(s);
 for(let i=0;i<pages.length;i++){const a=pages[i].items;a.push(LINE([[11,284],[199,284]],'#B9D0CC',.2),TEXT(11,289,'GROSSFAHNDUNG / SPIELREGELN',2.7,{bold:true,fill:'#536B70'}),TEXT(199,289,(i+1)+' / '+pages.length,2.7,{align:'right',fill:'#536B70'}))}
 return renderDocument(pages)
}
export async function protocolPDF({missions=true}={}){
 // Actual tickets: 63 x 38 mm. Three columns, nine rounds per A4 sheet.
 const pages=[],w=63,h=38,x0=8.5,gap=2,row=57,y0=48;
 for(let part=0;part<2;part++){
  const p=page(),a=p.items;
  heading(p,'MR. X – ZUGPROTOKOLL',part===0?'Blatt 1 · Runden 1–9':'Blatt 2 · Runden 10–18');
  a.push(TEXT(8.5,35,'Nur Zielfeldnummer eintragen und mit dem verwendeten Fahrticket abdecken.',3.35),TEXT(8.5,41,'Bei 100 % drucken. Ticketgrösse: 63 × 38 mm. Dunkle Kopfzeilen: Mr. X taucht auf.',3.15));
  for(let i=0;i<9;i++){
   const n=part*9+i+1,x=x0+(i%3)*(w+gap),y=y0+Math.floor(i/3)*row,rev=[4,8,12,16].includes(n);
   a.push(RECT(x,y,w,7,rev?INK:PALE),TEXT(x+2,y+4.8,'Runde '+n+(rev?' · AUFTAUCHEN':''),3.25,{bold:true,fill:rev?'#FFFFFF':INK}),RECT(x,y+7,w,h,'#FFFFFF','#78918F',.25),centered(x+w/2,y+22,'Zielfeldnummer',3.1,{fill:'#536B70'}),LINE([[x+13,y+32],[x+w-13,y+32]],INK,.4));
  }
  if(part===0){
   a.push(LINE([[8.5,220],[201.5,220]],'#78918F',.3,[1,1]),TEXT(8.5,225,'GEHEIMSTREIFEN – vor dem Spiel abschneiden und verdeckt aufbewahren',3.3,{bold:true,fill:TEAL}),TEXT(8.5,235,'Startfeld (kein Ticket): __________',4,{bold:true}));
   if(missions)for(let i=0;i<3;i++)a.push(TEXT(8.5,247+i*9,'Auftrag '+(i+1)+': Feld _________   Ort ____________________________   Besuch in Runde ____',3.3));
  }else{
   a.push(TEXT(8.5,225,'Nach dem letzten Fahndungszug der Runde 18: Spielende.',3.6,{bold:true,fill:TEAL}));
   a.push(TEXT(8.5,235,'Kontrolliert die Fahrten, indem ihr die Tickets nacheinander abhebt.',3.4));
  }
  a.push(TEXT(201.5,289,'Blatt '+(part+1)+' / 2',2.7,{align:'right',fill:'#536B70'}));pages.push(p)
 }
 return renderDocument(pages)
}
export async function markersPDF(){const p=page();heading(p,'SPIELFIGUREN','Optionale Papiermarker · ausschneiden und auf Karton kleben');for(let i=0;i<4;i++){const x=32+i*44,y=53,c=['#187D81','#A44531','#594B85','#132E39'][i];p.items.push(circ(x,y,5.5,c,INK,.25),centered(x,y+1.6,i===3?'X':String(i+1),4.4,{bold:true,fill:'#FFFFFF'}))}return renderPDF(p)}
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
export async function gamePackage(project,{tiles=true,margin=5,svg=true,missions=true,onProgress=()=>{}}={}){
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
 if(missions){onProgress(`${targets.length} Missionskarten mit Original-Kartenausschnitten …`);files.push(['02_Spielkarten/Missionskarten-Duplex.pdf',await missionPDF(board,[...targets].sort((a,b)=>zones.findIndex(z=>z.name===a.zone)-zones.findIndex(z=>z.name===b.zone)||a.number-b.number))])}
 files.push(['02_Spielkarten/Fahrtickets-Duplex.pdf',await bytes('Fahrtickets.pdf')],['03_Spielregeln/Spielregeln.pdf',await rulesPDF(p,targets.length,zones,{missions})],['03_Spielregeln/Zugprotokoll.pdf',await protocolPDF({missions})],['03_Spielregeln/Spielfiguren-Papiermarker.pdf',await markersPDF()],['04_Grafik/Spiellogo.png',await bytes('Spiellogo.png')],['04_Grafik/Kartenrueckseite.png',await bytes('Kartenrueckseite.png')],['05_Projekt/Karte.grossfahndung.json',JSON.stringify(project,null,2)],['05_Projekt/Missionsziele.json',JSON.stringify(targets.map(({id,number,name,zone})=>({id,number,name,zone})),null,2)],['06_Kartenwerkstatt/App-Anleitung.pdf',await bytes('App-Anleitung.pdf')],['06_Kartenwerkstatt/Schreibauftrag.pdf',await bytes('Schreibauftrag.pdf')],['06_Kartenwerkstatt/Krimi-Planungshilfe.pdf',await bytes('Krimi-Planungshilfe.pdf')],['06_Kartenwerkstatt/Bewertungsraster-Krimi.pdf',await bytes('Bewertungsraster-Krimi.pdf')]);
 const notes=[`GROSSFAHNDUNG – ${project.title}`,`Druck: ${p.frame.width} × ${p.frame.height} mm · 1:${p.frame.scale}`,(missions?`${targets.length} Missionskarten. Alle Karten wurden aus diesem Projekt erstellt.`:'Klassische Fahndung ohne Missionskarten.')+' Fahrtickets: 105 Karten. Fehlende Verkehrsmittel können vor dem Spiel ersetzt werden; siehe Spielregeln.','A4-Karten doppelseitig, lange Kante, 100 %. Originalkarte und A3-Blätter immer 100 % / tatsächliche Grösse, niemals an Papierformat anpassen.',plan?`A3: ${plan.rows} Reihen × ${plan.cols} Spalten (${plan.tiles.length} Seiten), ${plan.pw} × ${plan.ph} mm. Alle Zuschnitte gleich gross: ${panelMM(plan.coreWidth)} × ${panelMM(plan.coreHeight)} mm. Genau entlang der Schnittmarken schneiden (Zahlen gerundet). ${margin} mm Druckrand; je 8 mm gemeinsame Bildüberlappung zwischen benachbarten Teilen. Reihe/Spalte auf jedem Blatt. MONTAGE AUF KARTON: alle vier Seiten entlang der Marken trimmen, einzeln aufziehen und Kante an Kante in Reihen und Spalten zusammensetzen. KLEBEMONTAGE: links/oben an den Marken trimmen, rechts/unten den variierenden gedruckten Überstand zum Unterkleben stehen lassen; vor dem Kleben die Kachelgrenzen ausrichten. Am äusseren Kartenrand an den Marken schneiden. Bei grösserem nicht bedruckbarem Rand erneut exportieren.`:'A3-Teilblätter nicht gewählt.',unmatched.length?'Nicht automatisch zugeordnete freie Ortsnamen: '+unmatched.join(', '):'',missions&&targets.length<3?'WARNUNG: Variante B erfordert mindestens drei Missionsziele. Variante A bleibt möglich.':'',board.labelLayout?.hidden?.length?'Hinweis: Einige freie Ortsnamen konnten nicht kollisionsfrei platziert werden.':'',board.labelLayout?.hiddenStations?.length?'Nicht kollisionsfrei platzierbare Stationsnamen: '+board.labelLayout.hiddenStations.map(id=>p.nodes.find(n=>n.id===id)?.name||id).join(', '):'','Kartendaten: © swisstopo · BAV · © OpenStreetMap-Mitwirkende.'];
 files.push(['00_Druckanleitung.txt',notes.filter(Boolean).join('\n\n')]);onProgress('ZIP-Gesamtpaket wird erstellt …');return zipFiles(files)
}
