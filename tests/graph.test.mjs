import {test} from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {buildGraph,validate,paperLayout,PALETTE,BANK} from '../graph.mjs';import{makeScene,renderSVG}from'../render.mjs';import{renderPDF}from'../pdf.mjs';
const get=p=>JSON.parse(fs.readFileSync(new URL('../data/'+p,import.meta.url),'utf8'));
const data=get('network-source.json'),matrix=get('velo-matrix.json'),geography=get('geography.json');
const g=buildGraph(data,matrix);
for(const format of ['DIN_A0','DIN_A1','DIN_A2'])for(const density of [2,3,4])test(format+' / Dichte '+density,()=>{
 const graph=buildGraph(data,matrix,{format,density}),r=validate(graph,data,matrix);assert.equal(r.ok,true,r.errors.join('; '));assert.equal(r.metrics.nodes,120);assert.ok(r.metrics.velo_min_degree>=density);assert.equal(r.metrics.velo_bridges,0);assert.equal(r.metrics.public_components,1);assert.equal(r.metrics.ship_crossings,5);assert.equal(r.metrics.seataxi,42);
 assert.ok(r.metrics.minimum_station_spacing_mm>r.metrics.station_diameter_mm);assert.deepEqual(graph.color_palette,PALETTE);
});
test('Graph ist deterministisch',()=>assert.deepEqual(g,buildGraph(data,matrix)));
test('Keine künstliche Bahnverbindung Richterswil–Samstagern',()=>{assert.ok(!g.edges.some(e=>e.mode==='train'&&e.source===37&&e.target===52));assert.ok(g.edges.some(e=>e.mode==='train'&&e.source===20&&e.target===39))});
test('Sackgasse und fehlende Seetaxi-Kante führen zum Abbruch',()=>{const bad=structuredClone(g);bad.edges=bad.edges.filter(e=>e.mode!=='velo'||(e.source!==1&&e.target!==1));assert.equal(validate(bad,data,matrix).ok,false);const bad2=structuredClone(g);bad2.edges.splice(bad2.edges.findIndex(e=>e.mode==='seataxi'),1);assert.equal(validate(bad2,data,matrix).ok,false)});
test('Unbekannte ÖV-Kante / Schemaabweichung werden abgelehnt',()=>{const bad=structuredClone(g);bad.edges.find(e=>e.mode==='train').line_ref='Falsch';assert.equal(validate(bad,data,matrix).ok,false);const b=structuredClone(g);b.nodes[0].extra=1;assert.equal(validate(b,data,matrix).ok,false)});
test('Ein Ring pro Modus, Vektorlinien und parallele Slots',()=>{const sc=makeScene(g,{geography});assert.equal(sc.paths.length,g.edges.length);const svg=renderSVG(sc);assert.ok(svg.includes('width="1189mm" height="841mm"'));assert.ok(svg.includes('stroke-dasharray'));assert.equal(sc.items.filter(i=>i.type==='image').length,0);assert.equal(sc.items.filter(i=>i.type==='polygon').length,104);assert.ok(svg.includes('fill-rule="evenodd"'));assert.ok(svg.includes('font-style="italic"'));assert.ok(svg.includes(' C '));assert.equal(sc.items.filter(i=>i.type==='line'&&i.butt).length,g.nodes.reduce((s,n)=>s+n.available_modes.length,0));for(const e of g.edges)assert.ok(Math.abs(e.parallel_slot)<=e.total_parallel_edges-1)});
test('PDF Vektorinhalt statt Canvas und exaktes A0-Mass',async()=>{const sc=makeScene(g,{geography});const b=await renderPDF(sc);const s=await b.text();assert.match(s,/\/MediaBox \[0 0 3370\.3937 2383\.93701\]/);assert.match(s,/\/Helvetica-Bold/);assert.match(s,/\(120\) Tj/);assert.match(s,/startxref/);assert.ok(!s.includes('/Subtype /Image'));assert.match(s,/ f\* Q/);assert.match(s,/Helvetica-Oblique/);assert.ok(/ c [0-9.-]+ [0-9.-]+ l S Q/.test(s))});
test('Test JSON darf ohne gültige Geometrie nicht rendern',()=>{const b=structuredClone(g);b.nodes[0].render_offset_mm=[9999,9999];assert.throws(()=>makeScene(b),/Graph ungültig/)});
test('Amtliche Vektorgeometrien und Kartenausschnitt stimmen',()=>{
 const l=paperLayout();for(const k of Object.keys(l.bounds))assert.ok(Math.abs(l.bounds[k]-geography.bounds[k])<.02);
 assert.equal(geography.crs,'EPSG:2056');assert.match(geography.source,/swissTLMRegio 2026/);
 for(const [key,num] of Object.entries({forest:55,settlement:39,water:10,river:36,road:414,railway:85,boundary:54}))assert.equal(geography.layers[key].length,num);
 assert.equal(Object.keys(geography.route_guides).length,249);
 assert.ok(geography.layers.river.some(x=>x.name==='Sihl'));assert.ok(geography.layers.river.some(x=>x.name==='Reidbach'));
 assert.ok(geography.layers.road.some(x=>x.class==='motorway'));
 const b=l.bounds,inside=([x,y])=>x>=b.minE-.02&&x<=b.maxE+.02&&y>=b.minN-.02&&y<=b.maxN+.02;
 for(const [key,features]of Object.entries(geography.layers))for(const f of features){
  if(['forest','settlement','water'].includes(key))for(const ring of f){assert.deepEqual(ring[0],ring.at(-1));assert.ok(ring.every(inside))}
  else assert.ok(f.points.every(inside));
 }
});
test('Graph-Schnittstelle fordert map_labels ohne Zusatzfelder',()=>{
 assert.deepEqual(Object.keys(g).sort(),['color_palette','edges','map_labels','meta','nodes']);assert.equal(g.map_labels.length,38);
 const b=structuredClone(g);delete b.map_labels;assert.equal(validate(b,data,matrix).ok,false);
 const c=structuredClone(g);c.map_labels[0].coords_lv95=[0,0];assert.equal(validate(c,data,matrix).ok,false);
});
test('Keine fremde Station wird von einer Standard-Kante verdeckt',()=>{
 function distance(p,a,b){const dx=b[0]-a[0],dy=b[1]-a[1],t=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/(dx*dx+dy*dy||1)));return Math.hypot(p[0]-a[0]-t*dx,p[1]-a[1]-t*dy)}
 for(const format of ['DIN_A0','DIN_A1','DIN_A2'])for(const density of [2,3,4]){
  const sc=makeScene(buildGraph(data,matrix,{format,density}),{geography});
  assert.equal(sc.labelReport.boxes.length,g.map_labels.length);assert.equal(sc.labelReport.hidden.length,0);
  assert.ok(sc.routeStats.guided>150);assert.ok(sc.routeStats.rounded>150);
  const boxes=sc.labelReport.boxes,near=(p,b)=>Math.hypot(Math.max(0,b.x-p[0],p[0]-b.x-b.w),Math.max(0,b.y-p[1],p[1]-b.y-b.h));
  for(let i=0;i<boxes.length;i++){const b=boxes[i];for(const p of sc.positions.values())assert.ok(near(p,b)>=sc.layout.radius+sc.layout.k);
   for(let j=i+1;j<boxes.length;j++){const c=boxes[j];assert.ok(!(b.x<c.x+c.w&&b.x+b.w>c.x&&b.y<c.y+c.h&&b.y+b.h>c.y))}
  }
  const pairs=new Map();for(const p of sc.paths){const key=p.e.source+':'+p.e.target;if(!pairs.has(key))pairs.set(key,[]);pairs.get(key).push(p)}
  for(const ps of pairs.values())if(ps.length>1)for(const a of ps)for(const b of ps)if(a!==b){
   const pa=sc.positions.get(a.e.source),pb=sc.positions.get(a.e.target);
   for(let j=1;j<a.points.length;j++){const u=a.points[j-1],v=a.points[j],n=Math.max(1,Math.ceil(Math.hypot(u[0]-v[0],u[1]-v[1])/.5));
    for(let z=0;z<=n;z++){const p=u.map((x,k)=>x+(v[k]-x)*z/n);
     if([pa,pb].some(c=>Math.hypot(p[0]-c[0],p[1]-c[1])<=sc.layout.radius+.5))continue;
     let d=Infinity;for(let i=1;i<b.points.length;i++)d=Math.min(d,distance(p,b.points[i-1],b.points[i]));
     assert.ok(d>=1.75*sc.layout.k-.02,'Parallelüberdeckung: '+a.e.id+' '+b.e.id);
    }
   }
  }
  for(const {e,points} of sc.paths)for(const[id,p]of sc.positions)if(id!==e.source&&id!==e.target){
   const d=Math.min(...points.slice(1).map((v,k)=>distance(p,points[k],v)));
   assert.ok(d>=sc.layout.radius+.2,e.id+' nahe Station '+id+' in '+format);
  }
 }
});
