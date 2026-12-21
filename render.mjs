import {MODES,PALETTE,paperLayout,position,project,validate} from './graph.mjs';
const TAU=Math.PI*2, ink='#142e38', muted='#486169', gold='#ffd500';
export const MODE_NAME={velo:'Velo',bus:'Bus / PostAuto',train:'Bahn',ship:'Schiff / Fähre',seataxi:'Seetaxi'};
const num=n=>Number(n.toFixed(3)),fmt=n=>String(num(n));
const pt=(x,y)=>[x,y];
const norm=(a,b)=>{const dx=b[0]-a[0],dy=b[1]-a[1],d=Math.hypot(dx,dy)||1;return [-dy/d,dx/d]};
const pd=(p,a,b)=>{const dx=b[0]-a[0],dy=b[1]-a[1],t=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/(dx*dx+dy*dy||1)));return Math.hypot(p[0]-a[0]-t*dx,p[1]-a[1]-t*dy)};
function offsetPath(points,offset){
 return points.map((p,i)=>{
  if(!offset)return p;
  let n=norm(points[Math.max(0,i-1)],points[Math.min(points.length-1,i+1)]);
  if(i>0&&i<points.length-1){const a=norm(points[i-1],p),b=norm(p,points[i+1]),x=a[0]+b[0],y=a[1]+b[1],v=Math.hypot(x,y)||1,den=Math.max(.45,(x*a[0]+y*a[1])/v);n=[x/v/den,y/v/den]}
  return [p[0]+n[0]*offset,p[1]+n[1]*offset];
 });
}
// Find a short piecewise-linear path around nonincident stations. Parallel edges
// share a centre path so the physical spacing is preserved even round bends.
function route(a,b,others,clearance,map){
 const obs=others.filter(p=>pd(p,a,b)<clearance*3.4);
 const free=(p,q,r=clearance)=>obs.every(o=>pd(o,p,q)>=r-.02);
 if(free(a,b))return [a,b];
 const points=[a,b];
 for(const o of obs)for(let i=0;i<12;i++){const t=TAU*i/12,rad=clearance*1.13,p=[o[0]+rad*Math.cos(t),o[1]+rad*Math.sin(t)];
  if(p[0]<map.x||p[1]<map.y||p[0]>map.x+map.w||p[1]>map.y+map.h)continue;
  if(obs.every(c=>Math.hypot(c[0]-p[0],c[1]-p[1])>=clearance-.02))points.push(p)
 }
 const d=Array(points.length).fill(Infinity),prev=Array(points.length).fill(-1),seen=new Set();d[0]=0;
 for(let k=0;k<points.length;k++){
  let i=-1,best=Infinity;for(let j=0;j<d.length;j++)if(!seen.has(j)&&d[j]<best){i=j;best=d[j]}if(i<0||i===1)break;seen.add(i);
  for(let j=1;j<d.length;j++)if(j!==i&&!seen.has(j)){
   const v=d[i]+Math.hypot(points[i][0]-points[j][0],points[i][1]-points[j][1]);
   if(v<d[j]&&free(points[i],points[j])){d[j]=v;prev[j]=i}
  }
 }
 if(prev[1]<0)return [a,b];const path=[];for(let i=1;i>=0;i=prev[i]){path.push(points[i]);if(i===0)break}return path.reverse();
}
// Rounded corners as native cubic Béziers. Samples are used for collision checks.
const lerp=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
function curvePath(points,k){
 const commands=[],samples=[points[0]],start=points[0];let last=start;
 const addLine=p=>{if(distance(last,p)>1e-7){commands.push({kind:'L',p});samples.push(p);last=p}};
 for(let i=1;i<points.length-1;i++){
  const a=points[i-1],b=points[i],c=points[i+1],u=distance(a,b),v=distance(b,c);
  if(!u||!v)continue;
  const d=Math.min(u*.23,v*.23,5*k),p=lerp(b,a,d/u),q=lerp(b,c,d/v);
  addLine(p);
  const c1=lerp(p,b,2/3),c2=lerp(q,b,2/3);
  commands.push({kind:'C',c1,c2,p:q});
  for(let j=1;j<=12;j++){const t=j/12; samples.push(lerp(lerp(p,b,t),lerp(b,q,t),t))}
  last=q;
 }
 addLine(points.at(-1));return {start,commands,points:samples};
}
function guideRoute(hint,a,b,l,other,clearance){
 const raw=hint.points.map(p=>project(p,l)),cum=[0];
 for(let i=1;i<raw.length;i++)cum.push(cum.at(-1)+distance(raw[i-1],raw[i]));
 const total=cum.at(-1),direct=distance(a,b);if(total<1||direct<12*l.k)return null;
 // The physical road geometry is a reference, not a literal transport lane.
 // Blend with the schematic centre to absorb shifted station positions and reduce detours.
 const samples=[a];const n=Math.min(8,Math.max(2,Math.ceil(total/(18*l.k))));
 for(let i=1;i<n;i++){
  const t=i/n,j=cum.findIndex(x=>x>=t*total),p=lerp(raw[j-1],raw[j],(t*total-cum[j-1])/(cum[j]-cum[j-1]||1));
  const w=hint.kind==='train'?.82:.65;
  const q=lerp(lerp(a,b,t),p,w);
  if(distance(q,samples.at(-1))>l.k*2&&q[0]>l.map.x&&q[0]<l.map.x+l.map.w&&q[1]>l.map.y&&q[1]<l.map.y+l.map.h&&other.every(o=>distance(o,q)>=clearance*1.05))samples.push(q)
 }
 samples.push(b);if(samples.length<3)return null;
 let result=[a];
 for(let j=1;j<samples.length;j++)result.push(...route(samples[j-1],samples[j],other,clearance,l.map).slice(1));
 return result;
}
function safePath(p,other,min,map){
 return p.points.every(q=>q[0]>=map.x-.03&&q[0]<=map.x+map.w+.03&&q[1]>=map.y-.03&&q[1]<=map.y+map.h+.03)&&
  other.every(o=>p.points.slice(1).every((q,j)=>pd(o,p.points[j],q)>=min-.02))
}
function placeLabels(labels,l,positions,paths){
 const {map,k,radius}=l,boxes=[],hidden=[];
 const reserved=[{x:map.x+3*k,y:map.y+map.h-26*k,w:85*k,h:25*k},{x:map.x+map.w-25*k,y:map.y+2*k,w:24*k,h:24*k}];
 const intersects=(a,b)=>a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y;
 const boxDist=(p,b)=>Math.hypot(Math.max(0,b.x-p[0],p[0]-b.x-b.w),Math.max(0,b.y-p[1],p[1]-b.y-b.h));
 for(const label of labels){
  const major=label.type==='municipality',sz=(major?6.7:4.8)*k,anchor=project(label.coords_lv95,l);
  const bw=[...label.text].reduce((n,c)=>n+(c===' '?.34:/[ilI]/.test(c)?.40:/[MWmw]/.test(c)?.98:.76),0)*sz+2*k,bh=sz*1.32;
  let best=null,score=Infinity;
  const dirs=[[-1,0],[1,0],[0,-1],[0,1],[-1,-1],[1,-1],[-1,1],[1,1]];
  const candidates=[[0,0]];
  for(let r=1;r<=12;r++)for(const [dx,dy] of dirs)candidates.push([dx*r*4*k,dy*r*4*k]);
  for(const [dx,dy] of candidates){
   const x=anchor[0]+dx,y=anchor[1]+dy,b={x:x-bw/2,y:y-bh/2,w:bw,h:bh};
   if(b.x<map.x+2*k||b.y<map.y+2*k||b.x+b.w>map.x+map.w-2*k||b.y+b.h>map.y+map.h-2*k)continue;
   if([...positions.values()].some(p=>boxDist(p,b)<radius+1.2*k)||[...boxes,...reserved].some(o=>intersects(b,o)))continue;
   // We prefer space clear of the coloured public lines; station circles are a hard exclusion.
   let penalty=0;
   for(const p of paths){if(p.e.mode==='seataxi')continue;
    for(let i=1;i<p.points.length;i++){
     const a=p.points[i-1],c=p.points[i];
     if(Math.max(a[0],c[0])<b.x||Math.min(a[0],c[0])>b.x+b.w||Math.max(a[1],c[1])<b.y||Math.min(a[1],c[1])>b.y+b.h)continue;
     penalty+=1;break;
    }
   }
   const v=Math.hypot(dx,dy)+penalty*8*k;
   if(v<score){best={...b,center:[x,y],label,size:sz,major};score=v}
   if(v===0)break;
  }
  if(best)boxes.push(best);else hidden.push(label.text)
 }
 return {boxes,hidden};
}
// Array.from callback does not expose the array; use explicit step count.
function arcPoints(x,y,r,a,b){const n=Math.max(6,Math.ceil((b-a)/TAU*96));return Array.from({length:n+1},(_,i)=>[x+Math.cos(a+(b-a)*i/n)*r,y+Math.sin(a+(b-a)*i/n)*r])}
export function makeScene(graph,{showTaxi=true,showLabels=true,background=true,geography=null}={}){
 const report=validate(graph);if(!report.ok)throw Error('Graph ungültig: '+report.errors.slice(0,3).join(' '));
 const l=paperLayout(graph.meta.print_format),{w,h,k,map,panel,radius}=l, items=[];
 const add=(type,data)=>items.push({type,...data});
 const rect=(x,y,w,h,fill,stroke=null,sw=.3)=>add('rect',{x,y,w,h,fill,stroke,sw});
 const line=(points,stroke,sw,dash=null)=>add('line',{points,stroke,sw,dash});
 const circle=(x,y,r,fill,stroke=null,sw=.3)=>add('circle',{x,y,r,fill,stroke,sw});
 const text=(x,y,value,size,opts={})=>add('text',{x,y,value:String(value),size,fill:opts.fill||ink,bold:!!opts.bold,italic:!!opts.italic,align:opts.align||'left'});
 const positions=new Map(graph.nodes.map(n=>[n.id,position(n,l)]));
 const lineWidth=1.75*k,casing=.42*k,step=1.52*k;
 rect(0,0,w,h,'#fbfbf7');
 // Header, map and side panel form one board.
 rect(0,0,w,43*k,ink);text(15*k,28*k,'ZÜRICHSEE // VERFOLGUNGSJAGD',20*k,{bold:true,fill:'#ffffff'});
 text(w-15*k,17*k,'REGION WÄDENSWIL',7*k,{align:'right',fill:'#eaf0ed',bold:true});
 text(w-15*k,29*k,`${graph.nodes.length} Stationen  ·  ${graph.meta.print_format.replace('DIN_','DIN ')}  ·  24 Züge`,6.5*k,{align:'right',fill:'#ffffff'});
 rect(map.x,map.y,map.w,map.h,background?'#EAECE6':'#ffffff');
 if(background&&geography){
  const L=geography.layers, P=pts=>pts.map(p=>project(p,l));
  for(const [layer,fill] of [['forest','#C8D6C3'],['settlement','#DCDAD3'],['water','#B8D8E8']])
   for(const rings of L[layer])add('polygon',{rings:rings.map(P),fill,stroke:null});
  for(const f of L.river)line(P(f.points),'#81B4CF',(f.name==='Sihl'?1.40:.65)*k);
  for(const f of L.boundary)line(P(f.points),'#AEBAB0',.30*k,[2.5*k,2*k]);
  for(const f of L.railway)line(P(f.points),'#A7AAA5',.37*k);
  for(const f of L.road){const sw=({motorway:1.12,main:.8,local:.47})[f.class]*k;line(P(f.points),'#B8BAB2',sw+.34*k)}
  for(const f of L.road){const sw=({motorway:1.12,main:.8,local:.47})[f.class]*k;line(P(f.points),'#FFFFFF',sw)}
 }
 rect(map.x,map.y,map.w,map.h,null,ink,.6*k);
 const groups=new Map();for(const e of graph.edges){const key=e.source+':'+e.target;if(!groups.has(key))groups.set(key,[]);groups.get(key).push(e)}
 const paths=[],routeStats={guided:0,schematic:0,water:0,rounded:0};
 for(const [pair,g] of groups){
  const a=positions.get(g[0].source),b=positions.get(g[0].target),other=[...positions].filter(([i])=>i!==g[0].source&&i!==g[0].target).map(([,p])=>p);
  const onlyTaxi=g.every(e=>e.mode==='seataxi'),max=Math.max(...g.map(e=>Math.abs(e.parallel_slot*step))),water=g.every(e=>['ship','seataxi'].includes(e.mode));
  const clearance=radius+max+(onlyTaxi?.66*k:lineWidth+casing*2)/2+.76*k,min=radius+(onlyTaxi?.78:1.52)*k;
  const hint=!water&&geography?.route_guides[pair],guided=hint&&guideRoute(hint,a,b,l,other,clearance);
  const variants=[];
  if(guided)variants.push([guided,true]);
  variants.push([route(a,b,other,clearance,map),false]);
  variants.push([route(a,b,other,clearance+.6*k,map),false]);
  variants.push([route(a,b,other,clearance+1.3*k,map),false]);
  let chosen=null,used=false;
  for(const [center,geo] of variants){
   const offsets=g.map(e=>offsetPath(center,e.parallel_slot*step));
   // Rounded paths use true cubic Béziers; preserve the same centreline for parallels.
   const curves=offsets.map(p=>curvePath(p,k));
   if(curves.every(p=>safePath(p,other,min,map))){chosen=curves;used=geo;break}
   const lines=offsets.map(p=>({start:p[0],commands:p.slice(1).map(p=>({kind:'L',p})),points:p}));
   if(lines.every(p=>safePath(p,other,min,map))){chosen=lines;used=geo;break}
  }
  if(!chosen){const center=route(a,b,other,clearance,map);chosen=g.map(e=>{const p=offsetPath(center,e.parallel_slot*step);return {start:p[0],commands:p.slice(1).map(p=>({kind:'L',p})),points:p}})}
  routeStats[water?'water':used?'guided':'schematic']++;
  if(chosen.some(p=>p.commands.some(c=>c.kind==='C')))routeStats.rounded++;
  for(let i=0;i<g.length;i++){const e=g[i];if(e.mode==='seataxi'&&!showTaxi)continue;paths.push({e,...chosen[i]})}
 }
 const addPath=(p,stroke,sw,dash=null)=>add('line',{points:p.points,start:p.start,commands:p.commands,stroke,sw,dash});
 for(const p of paths.filter(p=>p.e.mode==='seataxi'))addPath(p,graph.color_palette.seataxi,.66*k,[2.7*k,2.7*k]);
 for(const p of paths.filter(p=>p.e.mode!=='seataxi'))addPath(p,'#ffffff',lineWidth+casing*2);
 for(const p of paths.filter(p=>p.e.mode!=='seataxi'))addPath(p,graph.color_palette[p.e.mode],lineWidth);
 // Geography labels are positioned before stations, never underneath a circle.
 const labelReport=showLabels?placeLabels(graph.map_labels,l,positions,paths):{boxes:[],hidden:[]};
 for(const b of labelReport.boxes)text(b.center[0],b.center[1]+b.size*.32,b.label.text,b.size,{align:'center',bold:b.major,italic:!b.major,fill:b.major?'#4A4A4A':'#5E665E'});
 // Stations are painted last; water-taxi intersections away from circles do not form junctions.
 for(const n of graph.nodes){
  const [x,y]=positions.get(n.id);circle(x,y,radius+.38*k,'#ffffff',ink,.5*k);
  const modes=n.available_modes,ringW=radius*.3,ringR=radius-ringW/2;
  for(let i=0;i<modes.length;i++){
   const a=-Math.PI/2+i*TAU/modes.length,b=-Math.PI/2+(i+1)*TAU/modes.length;
   // butt-ended arcs meet exactly. White core is separate. Segments are true vector paths.
   const points=arcPoints(x,y,ringR,a,b);
   add('line',{points,stroke:graph.color_palette[modes[i]],sw:ringW,dash:null,butt:true});
  }
  circle(x,y,radius-ringW-.12*k,'#ffffff',ink,.22*k);
  text(x,y+radius*(n.id>=100?.24:.30),n.id,radius*(n.id>=100?.70:.92),{bold:true,align:'center',fill:'#111820'});
 }
 const px=panel.x,py=panel.y,pw=panel.w, pad=15*k;
 rect(px,py,pw,panel.h,'#ffffff', '#c8d2d0',.6*k);
 let yy=py+30*k;
 text(px+pad,yy,'VERKEHRSMITTEL',12*k,{bold:true});yy+=19*k;
 const descriptions={velo:'Kurze Verbindungen im lokalen Wegenetz',bus:'Regionale Linien und Ortsbusse',train:'Benachbarte Bahnhöfe',ship:'Fünf öffentliche Seequerungen',seataxi:'Nur die flüchtende Person'};
 for(const m of MODES){
  const y=yy+5*k;line([[px+pad,y],[px+pad+28*k,y]],PALETTE[m],m==='seataxi'?1.4*k:3*k,m==='seataxi'?[4*k,3*k]:null);
  text(px+pad+36*k,y+2*k,MODE_NAME[m],9*k,{bold:true});text(px+pad,y+13*k,descriptions[m],6*k,{fill:muted});yy+=35*k;
 }
 text(px+pad,yy+3*k,'Seetaxi: Alle Stationen mit schwarzem Ringsegment',6.0*k,{fill:muted});text(px+pad,yy+13*k,'sind mit allen markierten Gegenüber-Stationen verbunden.',6.0*k,{fill:muted});yy+=29*k;
 line([[px+pad,yy],[px+pw-pad,yy]],'#d8e2df',.5*k);yy+=25*k;
 text(px+pad,yy,'RUNDEN',12*k,{bold:true});text(px+pw-pad,yy,'Auftauchen',6.5*k,{align:'right',fill:muted,bold:true});yy+=15*k;
 const cell=42*k,gap=6*k;
 for(let i=0;i<24;i++){const x=px+pad+(i%6)*(cell+gap),y=yy+Math.floor(i/6)*(cell+gap),reveal=graph.meta.reveal_turns.includes(i+1);
  rect(x,y,cell,cell,reveal?ink:'#eef2ef',reveal?ink:'#c9d5d2',.65*k);
  text(x+cell/2,y+cell*.63,i+1,11*k,{bold:true,align:'center',fill:reveal?'#ffffff':ink});
 }
 yy+=4*(cell+gap)+14*k;
 text(px+pad,yy,'SPIELREGELN',12*k,{bold:true});yy+=17*k;
 const rules=['1  Pro Zug eine farbige Verbindung benutzen.','2  Nur Kreise sind Stationen; Kreuzungen zählen nicht.','3  Die flüchtende Person bewegt sich verdeckt.','4  In den dunklen Runden die Position aufdecken.','5  Seetaxi nur für die flüchtende Person.','6  Ermittlung gewinnt durch Erreichen der Zielstation.','7  Die flüchtende Person gewinnt nach Zug 24.'];
 for(const rule of rules){text(px+pad,yy,rule,6.5*k,{fill:ink});yy+=15*k}
 yy+=12*k;line([[px+pad,yy],[px+pw-pad,yy]],'#d8e2df',.5*k);yy+=20*k;
 text(px+pad,yy,'KARTENINFORMATION',8*k,{bold:true});yy+=12*k;
 text(px+pad,yy,'LV95 · schematisiertes Spielnetz auf realer Karte',6*k,{fill:muted});yy+=11*k;
 text(px+pad,yy,'© swisstopo · swissTLMRegio 2026 · OSM / ÖV',6*k,{fill:muted});yy+=10*k;
 text(px+pad,yy,'Generalisierte Vektorkarte · keine Fahrplanauskunft.',5.6*k,{fill:muted});
 // North arrow and scale bar inside map, outside the active area at far bottom-left.
 const sx=map.x+9*k,sy=map.y+map.h-9*k,km=1000000/l.scale;
 rect(sx-3*k,sy-15*k,km+18*k,18*k,'#ffffff');
 line([[sx,sy],[sx+km,sy]],ink,1.1*k);line([[sx,sy-2*k],[sx,sy+2*k]],ink,.7*k);line([[sx+km,sy-2*k],[sx+km,sy+2*k]],ink,.7*k);
 text(sx+km/2,sy-4*k,'1 km',4.4*k,{align:'center'});
 const nx=map.x+map.w-14*k,ny=map.y+13*k;circle(nx,ny,9*k,'#ffffff',ink,.35*k);line([[nx,ny+5*k],[nx,ny-5*k]],ink,.8*k);line([[nx-3*k,ny-1*k],[nx,ny-5*k],[nx+3*k,ny-1*k]],ink,.8*k);text(nx,ny+8*k,'N',3.5*k,{align:'center',bold:true});
 return {layout:l,items,paths,positions,routeStats,labelReport};
}
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
export function renderSVG(scene,{images={},preview=false}={}){
 const {layout:{w,h},items}=scene;
 const f=fmt,body=items.map(i=>{
  if(i.type==='rect')return `<rect x="${f(i.x)}" y="${f(i.y)}" width="${f(i.w)}" height="${f(i.h)}" fill="${i.fill||'none'}"${i.stroke?` stroke="${i.stroke}" stroke-width="${f(i.sw)}"`:''}/>`;
  if(i.type==='polygon')return `<path d="${i.rings.map(r=>'M '+r.map(p=>p.map(f).join(' ')).join(' L ')+' Z').join(' ')}" fill="${i.fill}" fill-rule="evenodd"/>`;
  if(i.type==='image')return `<image x="${f(i.x)}" y="${f(i.y)}" width="${f(i.w)}" height="${f(i.h)}" preserveAspectRatio="none" href="${esc(images[i.file]||i.file)}"/>`;
  if(i.type==='circle')return `<circle cx="${f(i.x)}" cy="${f(i.y)}" r="${f(i.r)}" fill="${i.fill||'none'}"${i.stroke?` stroke="${i.stroke}" stroke-width="${f(i.sw)}"`:''}/>`;
  if(i.type==='line'&&i.commands){const xy=p=>p.map(f).join(' '),d='M '+xy(i.start)+' '+i.commands.map(c=>c.kind==='L'?'L '+xy(c.p):'C '+xy(c.c1)+' '+xy(c.c2)+' '+xy(c.p)).join(' ');return `<path d="${d}" fill="none" stroke="${i.stroke}" stroke-width="${f(i.sw)}" stroke-linejoin="round" stroke-linecap="round"${i.dash?` stroke-dasharray="${i.dash.map(f).join(' ')}"`:''}/>`}
  if(i.type==='line')return `<polyline points="${i.points.map(p=>p.map(f).join(',')).join(' ')}" fill="none" stroke="${i.stroke}" stroke-width="${f(i.sw)}" stroke-linejoin="round" stroke-linecap="${i.butt?'butt':'round'}"${i.dash?` stroke-dasharray="${i.dash.map(f).join(' ')}"`:''}/>`;
  if(i.type==='text')return `<text x="${f(i.x)}" y="${f(i.y)}" fill="${i.fill}" font-size="${f(i.size)}" font-weight="${i.bold?700:400}" font-style="${i.italic?'italic':'normal'}" text-anchor="${({left:'start',center:'middle',right:'end'})[i.align]}" font-family="Arial, Helvetica, sans-serif">${esc(i.value)}</text>`;
  return '';
 }).join('\n');
 return `<svg xmlns="http://www.w3.org/2000/svg" width="${f(w)}mm" height="${f(h)}mm" viewBox="0 0 ${w} ${h}" role="img" aria-label="Spielfeld Zürichsee" ${preview?'style="width:100%;height:auto;display:block"':''}>${body}</svg>`
}
