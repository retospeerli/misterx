// Zürichsee-Verfolgungsnetz: separate, deterministic build & validation.
export const MODES=['velo','bus','train','ship','seataxi'];
export const PALETTE=Object.freeze({velo:'#FFD500',bus:'#00A859',train:'#E30613',ship:'#0072CE',seataxi:'#1A1A1A'});
export const PAPER={DIN_A0:[1189,841],DIN_A1:[841,594],DIN_A2:[594,420]};
export const REVEAL=[3,8,13,18,24];
export const BANK=n=>n.sector==='D_Rechtes_Seeufer'?1:0;
const key=(a,b)=>[Math.min(a,b),Math.max(a,b)].join(':');
const pair=(a,b)=>[Math.min(a,b),Math.max(a,b)];
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
export function paperLayout(format='DIN_A0'){
 const p=PAPER[format];if(!p)throw Error('Unbekanntes DIN-Format');
 const [w,h]=p, k=w/1189, map={x:365*k,y:54*k,w:810*k,h:773*k};
 // Unveränderlicher LV95-Kartenausschnitt, isotroper Massstab.
 const center=[2692880,1232295], groundH=14650,groundW=groundH*map.w/map.h;
 const bounds={minE:center[0]-groundW/2,maxE:center[0]+groundW/2,minN:center[1]-groundH/2,maxN:center[1]+groundH/2};
 const radius={DIN_A0:6.5,DIN_A1:5.6,DIN_A2:4.65}[format];
 return {format,w,h,k,map,bounds,radius,spacing:2*radius+1.4,scale:groundH/map.h*1000,panel:{x:14*k,y:54*k,w:333*k,h:773*k}};
}
export function project(coords,l){const {map:m,bounds:b}=l;return [m.x+(coords[0]-b.minE)/(b.maxE-b.minE)*m.w,m.y+(b.maxN-coords[1])/(b.maxN-b.minN)*m.h]}
export function position(n,l){const p=project(n.coords_lv95,l);return p.map((v,i)=>v+n.render_offset_mm[i])}
function adjacency(ids,edges){const m=new Map(ids.map(i=>[i,new Set()]));for(const e of edges){m.get(e.source)?.add(e.target);m.get(e.target)?.add(e.source)}return m}
function components(ids,edges){const a=adjacency(ids,edges),seen=new Set(),out=[];for(const id of ids){if(seen.has(id))continue;const c=[],q=[id];seen.add(id);while(q.length){const z=q.pop();c.push(z);for(const w of a.get(z)||[])if(!seen.has(w)){seen.add(w);q.push(w)}}out.push(c)}return out}
function bridges(ids,edges){
 const adj=adjacency(ids,edges),visit=new Map(),low=new Map(),out=[];let t=0;
 function dfs(v,p){visit.set(v,++t);low.set(v,t);for(const u of adj.get(v)){if(u===p)continue;if(visit.has(u))low.set(v,Math.min(low.get(v),visit.get(u)));else{dfs(u,v);low.set(v,Math.min(low.get(v),low.get(u)));if(low.get(u)>visit.get(v))out.push(pair(u,v))}}}
 for(const i of ids)if(!visit.has(i))dfs(i,-1);return out;
}
// Build sparse velo network from actual routed distances, never cross the lake on land.
// 1) minimum spanning tree per shore; 2) min degree two; 3) remove bridges; 4) local alternatives.
export function buildVelo(nodes,matrix,{density=3}={}){
 if(![2,3,4].includes(density))throw Error('Velodichte muss 2, 3 oder 4 sein.');
 const byId=new Map(nodes.map(n=>[n.id,n])),dir=new Map(matrix.map(([a,b,d])=>[a+':'+b,d])),candidates=[];
 for(const a of nodes)for(const b of nodes){if(a.id>=b.id||BANK(a)!==BANK(b))continue;
  const r1=dir.get(a.id+':'+b.id),r2=dir.get(b.id+':'+a.id);
  if(!Number.isFinite(r1)||!Number.isFinite(r2))continue;
  const d=(r1+r2)/2,g=dist(a.coords_lv95,b.coords_lv95)/1000;
  // Discard excessive detours (including ferry/road loops); exception: very close stop complexes.
  if(d>5.8||d>Math.max(g*3.5,g+1.2)||d<0)continue;
  candidates.push({source:a.id,target:b.id,mode:'velo',line_ref:'OSM / Veloweg',d,score:d+.12*g});
 }
 candidates.sort((a,b)=>a.score-b.score||a.source-b.source||a.target-b.target);
 const out=[],selected=new Set(),degree=new Map(nodes.map(n=>[n.id,0]));
 const add=c=>{const k=key(c.source,c.target);if(selected.has(k))return false;selected.add(k);out.push(c);degree.set(c.source,degree.get(c.source)+1);degree.set(c.target,degree.get(c.target)+1);return true};
 const uf=new Map(nodes.map(n=>[n.id,n.id]));function root(x){while(uf.get(x)!==x)x=uf.get(x);return x}
 for(const c of candidates){let a=root(c.source),b=root(c.target);if(a!==b){add(c);uf.set(a,b)}}
 const ids=nodes.map(n=>n.id);
 for(let pass=0;pass<4;pass++)for(const id of ids){
  while(degree.get(id)<2){const c=candidates.find(e=>(e.source===id||e.target===id)&&!selected.has(key(e.source,e.target)));if(!c)break;add(c)}
 }
 // Make local alternatives, prioritising low-degree nodes and limiting excess hubs.
 for(let k=2;k<density;k++)for(const id of ids){
  if(degree.get(id)>k)continue;
  const c=candidates.find(e=>(e.source===id||e.target===id)&&!selected.has(key(e.source,e.target))&&degree.get(e.source)<5&&degree.get(e.target)<5);
  if(c)add(c);
 }
 // Eliminate bridges on each shore, if a routed alternative exists.
 for(let i=0;i<ids.length;i++){
  const bs=bridges(ids,out);if(!bs.length)break;let changed=false;
  for(const [a,b] of bs){if(!out.some(e=>key(e.source,e.target)===key(a,b)))continue;
   const comps=components(ids,out.filter(e=>key(e.source,e.target)!==key(a,b)));
   const ca=new Set(comps.find(c=>c.includes(a))),cb=new Set(comps.find(c=>c.includes(b)));
   const c=candidates.find(e=>!selected.has(key(e.source,e.target))&&((ca.has(e.source)&&cb.has(e.target))||(cb.has(e.source)&&ca.has(e.target))));
   if(c){add(c);changed=true;break}
  }if(!changed)break;
 }
 return out.map(({d,score,...e})=>e);
}
export function separateNodes(nodes,l){
 const anchors=nodes.map(n=>project(n.coords_lv95,l)),p=anchors.map(x=>[...x]),s=l.spacing+0.04;
 const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),m=l.map,r=l.radius+1.5;
 let min=Infinity;
 for(let step=0;step<1800;step++){
  // Spring to source point, decaying to zero so hard constraint converges.
  const tether=step<450?.018*(1-step/450):0;
  for(let i=0;i<p.length;i++)for(let k=0;k<2;k++)p[i][k]+=(anchors[i][k]-p[i][k])*tether;
  min=Infinity;
  for(let i=0;i<p.length;i++)for(let j=i+1;j<p.length;j++){
   let dx=p[j][0]-p[i][0],dy=p[j][1]-p[i][1],d=Math.hypot(dx,dy);min=Math.min(min,d);
   if(d>=s)continue;if(d<1e-7){dx=Math.cos(i*2.4+j);dy=Math.sin(i*2.4+j);d=1e-7}
   const len=Math.hypot(dx,dy),push=(s-d)*.51,ux=dx/len,uy=dy/len;
   p[i][0]-=ux*push;p[i][1]-=uy*push;p[j][0]+=ux*push;p[j][1]+=uy*push;
  }
  for(const xy of p){xy[0]=clamp(xy[0],m.x+r,m.x+m.w-r);xy[1]=clamp(xy[1],m.y+r,m.y+m.h-r)}
  if(step>450&&min>=l.spacing+.015)break;
 }
 return nodes.map((n,i)=>({...n,render_offset_mm:p[i].map((v,k)=>+((v-anchors[i][k]).toFixed(3)))}));
}
function derive(nodes,edges){
 const modes=new Map(nodes.map(n=>[n.id,new Set()])),groups=new Map();
 for(const e of edges){modes.get(e.source)?.add(e.mode);modes.get(e.target)?.add(e.mode);const k=key(e.source,e.target);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(e)}
 for(const group of groups.values()){group.sort((a,b)=>MODES.indexOf(a.mode)-MODES.indexOf(b.mode));group.forEach((e,i)=>{e.parallel_slot=2*i-(group.length-1);e.total_parallel_edges=group.length})}
 return nodes.map(n=>({...n,available_modes:MODES.filter(m=>modes.get(n.id).has(m))}));
}
export function buildGraph(data,matrix,{format='DIN_A0',density=3}={}){
 const raw=data.nodes, nodes=raw.map(({id,name,sector,coords_lv95,is_shoreline})=>({id,name,sector,coords_lv95:[...coords_lv95],render_offset_mm:[0,0],is_shoreline,available_modes:[]}));
 const rawEdges=[...buildVelo(nodes,matrix,{density}),...['bus','train','ship'].flatMap(mode=>data[mode].map(e=>({...e,mode})))];
 // A private water taxi can go from ANY marked shore station to ANY opposite-shore station.
 const shore=nodes.filter(n=>n.is_shoreline);
 for(const a of shore)for(const b of shore)if(a.id<b.id&&BANK(a)!==BANK(b))rawEdges.push({source:a.id,target:b.id,mode:'seataxi',line_ref:'Privates Seetaxi'});
 const map=new Map();
 for(const e of rawEdges){const [a,b]=pair(e.source,e.target),id='e_'+a+'_'+b+'_'+e.mode;
  if(a!==b&&!map.has(id))map.set(id,{id,source:a,target:b,mode:e.mode,line_ref:e.line_ref,parallel_slot:0,total_parallel_edges:1})}
 const edges=[...map.values()].sort((a,b)=>a.source-b.source||a.target-b.target||MODES.indexOf(a.mode)-MODES.indexOf(b.mode));
 const positioned=separateNodes(derive(nodes,edges),paperLayout(format));
 return {meta:{region:'Waedenswil_Zuerichsee',crs:'EPSG:2056',print_format:format,total_nodes:nodes.length,reveal_turns:[...REVEAL]},color_palette:{...PALETTE},map_labels:structuredClone(data.map_labels||[]),nodes:positioned,edges};
}
export function validate(graph,source=null,matrix=null){
 const errors=[],warnings=[],metrics={};
 const fail=s=>errors.push(s);
 if(!graph||!Array.isArray(graph.nodes)||!Array.isArray(graph.edges)||!Array.isArray(graph.map_labels)||!graph.meta||!graph.color_palette)return {ok:false,errors:['JSON-Struktur ungültig.'],warnings,metrics};
 const exact=(o,keys)=>o&&Object.keys(o).sort().join('|')===keys.split(' ').sort().join('|');
 if(!exact(graph,'meta color_palette map_labels nodes edges'))fail('Unerlaubte zusätzliche Graph-Felder.');
 const {meta,nodes,edges,color_palette,map_labels}=graph;
 if(!exact(meta,'region crs print_format total_nodes reveal_turns'))fail('Meta-Felder entsprechen nicht dem JSON-Schema.');
 if(!exact(color_palette,'velo bus train ship seataxi'))fail('Farbpalette entspricht nicht dem JSON-Schema.');
 const matrixMap=matrix?new Map(matrix.map(([a,b,d])=>[a+':'+b,d])):null; const l=PAPER[meta.print_format]?paperLayout(meta.print_format):null;
 if(!l||meta.region!=='Waedenswil_Zuerichsee'||meta.crs!=='EPSG:2056'||JSON.stringify(meta.reveal_turns)!==JSON.stringify(REVEAL))fail('Metadaten entsprechen nicht dem Schema.');
 const labelNames=new Set();
 for(const label of map_labels){
  if(!exact(label,'text type coords_lv95')||typeof label.text!=='string'||!label.text.trim()||labelNames.has(label.text)||!['municipality','landmark_flur'].includes(label.type)||!Array.isArray(label.coords_lv95)||label.coords_lv95.length!==2||!label.coords_lv95.every(Number.isFinite)){fail('Ungültiges Kartenlabel.');continue}
  labelNames.add(label.text);
  if(l){const [x,y]=label.coords_lv95,b=l.bounds;if(x<b.minE||x>b.maxE||y<b.minN||y>b.maxN)fail('Kartenlabel ausserhalb des LV95-Ausschnitts: '+label.text)}
 }
 if(!map_labels.length)fail('Kartenlabels fehlen.');
 if(source&&JSON.stringify(map_labels)!==JSON.stringify(source.map_labels))fail('Kartenlabels entsprechen nicht dem geografischen Datenbestand.');
 metrics.map_labels=map_labels.length;
 if(meta.total_nodes!==nodes.length||nodes.length!==120)fail('Genau 120 Stationen erforderlich.');
 if(MODES.some(m=>color_palette[m]!==PALETTE[m]))fail('Farbpalette ungültig.');
 const map=new Map(),validNodes=[];
 for(const n of nodes){
  if(!n||!Number.isInteger(n.id)||n.id<1||n.id>120||map.has(n.id)||typeof n.name!=='string'||!n.name.trim()||!Array.isArray(n.coords_lv95)||n.coords_lv95.length!==2||!n.coords_lv95.every(Number.isFinite)||!Array.isArray(n.render_offset_mm)||n.render_offset_mm.length!==2||!n.render_offset_mm.every(Number.isFinite)||typeof n.is_shoreline!=='boolean'||!['A_Linkes_Seeufer','B_Waedenswiler_Berg','C_Zimmerberg_Sihltal','D_Rechtes_Seeufer'].includes(n.sector)){fail('Ungültige Station / ID.');continue}
  if(!exact(n,'id name sector coords_lv95 render_offset_mm is_shoreline available_modes'))fail('Unerlaubte Stationsfelder: '+n.id);
  if(source){const orig=source.nodes.find(s=>s.id===n.id);if(!orig||orig.name!==n.name||orig.sector!==n.sector||orig.is_shoreline!==n.is_shoreline||dist(orig.coords_lv95,n.coords_lv95)>.001)fail('Station passt nicht zum Datenbestand: '+n.id)}
  map.set(n.id,n);validNodes.push(n)
 }
 const valid=[],ids=new Set(),groups=new Map(), modes=new Map(validNodes.map(n=>[n.id,new Set()]));
 for(const e of edges){
  if(!e||!map.has(e.source)||!map.has(e.target)||e.source>=e.target||!MODES.includes(e.mode)||typeof e.line_ref!=='string'||e.id!=='e_'+e.source+'_'+e.target+'_'+e.mode||ids.has(e.id)){fail('Ungültige oder doppelte Kante.');continue}
  if(!exact(e,'id source target mode line_ref parallel_slot total_parallel_edges'))fail('Unerlaubte Kantenfelder: '+e.id);
  ids.add(e.id);valid.push(e);const a=map.get(e.source),b=map.get(e.target),k=key(a.id,b.id);
  if(!groups.has(k))groups.set(k,[]);groups.get(k).push(e);modes.get(a.id).add(e.mode);modes.get(b.id).add(e.mode);
  if(['velo','bus','train'].includes(e.mode)&&BANK(a)!==BANK(b))fail('Landverkehr über den See: '+e.id);
  if(['ship','seataxi'].includes(e.mode)&&(!a.is_shoreline||!b.is_shoreline))fail('Wasserkante ohne Uferstation: '+e.id);
  if(e.mode==='seataxi'&&BANK(a)===BANK(b))fail('Seetaxi muss gegenüberliegende Ufer verbinden.');
  if(source&&['bus','train','ship'].includes(e.mode)&&!source[e.mode].some(r=>key(r.source,r.target)===k&&r.line_ref===e.line_ref))fail('Unbelegte ÖV-Kante: '+e.id);
  if(matrixMap&&e.mode==='velo'){const d1=matrixMap.get(a.id+':'+b.id),d2=matrixMap.get(b.id+':'+a.id),g=dist(a.coords_lv95,b.coords_lv95)/1000,d=(d1+d2)/2;if(!Number.isFinite(d)||d>5.8||d>Math.max(g*3.5,g+1.2))fail('Nicht routbare Velokante: '+e.id)}
 }
 for(const group of groups.values()){const s=[...group].sort((a,b)=>MODES.indexOf(a.mode)-MODES.indexOf(b.mode));s.forEach((e,i)=>{if(e.total_parallel_edges!==s.length||e.parallel_slot!==2*i-(s.length-1))fail('Parallelversatz ungültig: '+e.id)})}
 for(const n of validNodes){const expected=MODES.filter(m=>modes.get(n.id).has(m));if(JSON.stringify(expected)!==JSON.stringify(n.available_modes))fail('Verkehrsmittel der Station '+n.id+' stimmen nicht.')}
 const allids=[...map.keys()],velo=valid.filter(e=>e.mode==='velo'),publicEdges=valid.filter(e=>e.mode!=='seataxi'),cross=valid.filter(e=>e.mode==='ship'&&BANK(map.get(e.source))!==BANK(map.get(e.target))),shore=validNodes.filter(n=>n.is_shoreline),vAdj=adjacency(allids,velo);
 const degrees=allids.map(id=>vAdj.get(id).size);metrics.velo_min_degree=Math.min(...degrees);metrics.velo_max_degree=Math.max(...degrees);metrics.velo_mean_degree=+(degrees.reduce((a,b)=>a+b,0)/Math.max(1,degrees.length)).toFixed(2);
 for(const id of allids)if(vAdj.get(id).size<2)fail('Velo-Sackgasse bei Station '+id);
 metrics.velo_components=components(allids,velo).length; if(metrics.velo_components!==2)fail('Das Velonetz muss aus genau zwei verbundenen Ufernetzen bestehen.');
 metrics.public_components=components(allids,publicEdges).length;if(metrics.public_components!==1)fail('Gesamtnetz ohne Seetaxi ist nicht verbunden.');
 metrics.velo_bridges=bridges(allids,velo).length;if(metrics.velo_bridges)warnings.push(metrics.velo_bridges+' Velo-Brücken im Graphen (keine alternative Verbindung über diese Kante).');
 metrics.ship_crossings=cross.length;if(cross.length<4||cross.length>5)fail('Genau vier bis fünf öffentliche Seequerungen erforderlich.');
 let expected=0;for(const a of shore)for(const b of shore)if(a.id<b.id&&BANK(a)!==BANK(b)){expected++;if(!ids.has('e_'+a.id+'_'+b.id+'_seataxi'))fail('Fehlende Seetaxi-Verbindung '+a.id+'–'+b.id)}
 metrics.seataxi_expected=expected;metrics.seataxi=valid.filter(e=>e.mode==='seataxi').length;
 metrics.by_mode=Object.fromEntries(MODES.map(m=>[m,valid.filter(e=>e.mode===m).length]));
 metrics.nodes=validNodes.length;metrics.edges=valid.length;
 if(l){let min=Infinity,maxOffset=0; const p=validNodes.map(n=>position(n,l));
 for(let i=0;i<p.length;i++){const [x,y]=p[i],n=validNodes[i];maxOffset=Math.max(maxOffset,Math.hypot(...n.render_offset_mm));if(x<l.map.x+l.radius||y<l.map.y+l.radius||x>l.map.x+l.map.w-l.radius||y>l.map.y+l.map.h-l.radius)fail('Station ausserhalb Druckfläche: '+n.id);
 for(let j=i+1;j<p.length;j++){const d=dist(p[i],p[j]);min=Math.min(min,d);if(d<l.spacing-.003)fail('Stationsüberlappung '+n.id+' / '+validNodes[j].id)}}
 metrics.minimum_station_spacing_mm=+min.toFixed(3);metrics.station_diameter_mm=l.radius*2;metrics.maximum_render_offset_mm=+maxOffset.toFixed(2);
 }
 return {ok:!errors.length,errors,warnings,metrics};
}
