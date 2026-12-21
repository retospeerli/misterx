import {buildGraph, validate, paperLayout, position, MODES} from './graph.mjs';
import {makeScene,renderSVG,MODE_NAME} from './render.mjs';
import {renderPDF} from './pdf.mjs';
const $=id=>document.getElementById(id);
let source,matrix,geography,graph,report,scene,selected=null,zoom=1,format='DIN_A0',busy=false;
const json=async url=>{const res=await fetch(url);if(!res.ok)throw Error(url+' konnte nicht geladen werden (HTTP '+res.status+').');return res.json()};
function status(id,msg,kind=''){const el=$(id);el.textContent=msg;el.className='status '+kind}
function enable(value){for(const id of ['json','report','svg','pdf','stations','geographyDownload'])$(id).disabled=!value||busy}
function markFormat(f){format=f;document.querySelectorAll('[data-format]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.format===f)))}
function updateReport(){
 $('stats').replaceChildren();$('checks').replaceChildren();
 if(!report){$('stats').hidden=true;return}
 const m=report.metrics;$('stats').hidden=false;
 const entries=[['Stationen',m.nodes],['Kanten',m.edges],['Minimaler Velograd',m.velo_min_degree],['Seequerungen',m.ship_crossings]];
 for(const [label,value] of entries){const el=document.createElement('div');el.className='stat';const b=document.createElement('b');b.textContent=value;const small=document.createElement('span');small.textContent=label;el.append(b,small);$('stats').append(el)}
 const messages=report.ok?[
  '✓ Alle 120 Stationsnummern eindeutig.',
  '✓ Kein Velo-Knotengrad unter 2.',
  '✓ '+m.velo_components+' zusammenhängende Ufernetze; '+m.velo_bridges+' Velo-Brücken.',
  '✓ Alle Stationen öffentlich erreichbar.',
  '✓ '+m.ship_crossings+' öffentliche Seequerungen.',
  '✓ '+m.seataxi+' vollständige Seetaxi-Verbindungen.',
  '✓ Mindestabstand '+m.minimum_station_spacing_mm+' mm bei '+m.station_diameter_mm+' mm Durchmesser.',
  '✓ Parallelversatz und Verkehrsmittel konsistent.',
  '✓ '+m.map_labels+' geografisch verankerte Kartenlabels.',
  ...Object.entries(m.by_mode).map(([mode,c])=>MODE_NAME[mode]+': '+c+' Kanten')
 ]:report.errors;
 for(const s of [...messages,...report.warnings.map(w=>'Hinweis: '+w)]){const p=document.createElement('p');p.textContent=s;$('checks').append(p)}
}
function draw(){
 if(!graph||!report?.ok)return;
 scene=makeScene(graph,{showTaxi:$('taxi').checked,background:$('mapToggle').checked,showLabels:$('labels').checked,geography});
 $('board').innerHTML=renderSVG(scene,{preview:true});
 const {w,h,radius,scale}=scene.layout;
 $('sizeLabel').textContent=graph.meta.print_format.replace('DIN_','DIN ')+' · '+w+' × '+h+' mm · 1 : '+Math.round(scale).toLocaleString('de-CH')+' · Station Ø '+(radius*2)+' mm';
 $('board').style.width=(zoom*100)+'%';
 $('vectorStatus').textContent='Vektor · '+scene.labelReport.boxes.length+' Orts-/Flurtexte · '+scene.routeStats.guided+' geografisch geführte Knotenpaare · '+scene.routeStats.schematic+' schematische Landpaare';
 const svg=$('board').querySelector('svg');
 svg.addEventListener('click',e=>{const p=svg.createSVGPoint();p.x=e.clientX;p.y=e.clientY;const ctm=svg.getScreenCTM();if(!ctm)return;const a=p.matrixTransform(ctm.inverse());let near=null,min=radius+2;for(const [id,xy] of scene.positions){const d=Math.hypot(a.x-xy[0],a.y-xy[1]);if(d<min){min=d;near=id}}if(near)selectStation(near)});
 if(selected)highlight();
}
function validateAndDraw(g){
 graph=null;scene=null;enable(false);
 report=validate(g,source,matrix);updateReport();
 if(!report.ok){status('graphStatus','Graph ungültig – kein Rendering.','error');$('board').innerHTML='<div class="placeholder">Keine freigegebene Druckkarte. Bitte den Graphen prüfen.</div>';return}
 // Phase 1 ends here. JSON is authoritative and is serialised BEFORE the scene is drawn.
 const serialized=JSON.stringify(g);graph=JSON.parse(serialized);markFormat(graph.meta.print_format);
 status('graphStatus','Graph validiert · Druckkarte freigegeben','ok');
 draw();enable(true);selectStation(null);findStations()
}
function build(){
 if(!source||!matrix||busy)return;
 selected=null;enable(false);status('graphStatus','Graph wird aufgebaut …');status('exportStatus','');
 try{validateAndDraw(buildGraph(source,matrix,{format,density:Number($('density').value)}))}catch(e){status('graphStatus',e.message,'error')}
}
function highlight(){
 const svg=$('board').querySelector('svg');if(!svg)return;svg.querySelector('#station-highlight')?.remove();if(!selected)return;
 const pos=scene.positions.get(selected);if(!pos)return;const c=document.createElementNS('http://www.w3.org/2000/svg','circle');
 c.id='station-highlight';c.setAttribute('cx',pos[0]);c.setAttribute('cy',pos[1]);c.setAttribute('r',scene.layout.radius+1.8);c.setAttribute('fill','none');c.setAttribute('stroke','#142e38');c.setAttribute('stroke-width',1);c.setAttribute('stroke-dasharray','2 1');c.setAttribute('pointer-events','none');svg.append(c)
}
function selectStation(id){
 selected=id;highlight();if(!id||!graph){$('stationDetail').textContent='Eine Station anklicken, um ihre Verbindungen zu sehen.';return}
 const node=graph.nodes.find(n=>n.id===id);if(!node)return;
 let msg=node.id+' · '+node.name+'\n'+node.coords_lv95.join(' / ')+' (LV95)\n';
 for(const m of MODES){const ids=graph.edges.filter(e=>e.mode===m&&(e.source===id||e.target===id)).map(e=>e.source===id?e.target:e.source);if(ids.length)msg+='\n'+MODE_NAME[m]+': '+ids.join(', ')}
 $('stationDetail').textContent=msg;
}
function findStations(){const val=$('stationSearch').value.trim().toLowerCase();$('stationResults').replaceChildren();if(!val||!graph)return;for(const n of graph.nodes.filter(n=>String(n.id)===val||n.name.toLowerCase().includes(val)).slice(0,20)){const btn=document.createElement('button');btn.className='station-result';btn.textContent=n.id+' · '+n.name;btn.addEventListener('click',()=>selectStation(n.id));$('stationResults').append(btn)}}
function download(blob,file){const a=document.createElement('a');const url=URL.createObjectURL(blob);a.href=url;a.download=file;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),90000)}
function fileStem(){return 'SeeFahndung-Zuerichsee-'+graph.meta.print_format.replace('DIN_','')+'-v1.1.0'}
const toJson=(o,f)=>download(new Blob([JSON.stringify(o,null,2)],{type:'application/json'}),f);
const csv=s=>'"'+String(s).replaceAll('"','""')+'"';
async function doExport(kind){
 if(!graph||!report?.ok||busy)return;
 busy=true;enable(false);$('build').disabled=true;document.querySelectorAll('[data-format]').forEach(b=>b.disabled=true);
 try{
  const exportScene=makeScene(graph,{showTaxi:$('taxi').checked,background:$('mapToggle').checked,showLabels:$('labels').checked,geography});
  status('exportStatus','Bereite '+kind.toUpperCase()+' vor …');
  if(kind==='pdf'){const out=await renderPDF(exportScene);download(out,fileStem()+'.pdf');status('exportStatus','Vektor-PDF erstellt · '+(out.size/1024/1024).toFixed(2)+' MB · Originalformat','ok')}
  else{const svg=renderSVG(exportScene);download(new Blob(['<?xml version="1.0" encoding="UTF-8"?>\n'+svg],{type:'image/svg+xml'}),fileStem()+'.svg');status('exportStatus','Eigenständiges Vektor-SVG erstellt.','ok')}
 }catch(e){status('exportStatus','Export fehlgeschlagen: '+e.message,'error')}finally{busy=false;$('build').disabled=false;document.querySelectorAll('[data-format]').forEach(b=>b.disabled=false);enable(report?.ok)}
}
document.querySelectorAll('[data-format]').forEach(b=>b.addEventListener('click',()=>{markFormat(b.dataset.format);build()}));
$('build').addEventListener('click',build);$('density').addEventListener('change',build);
$('taxi').addEventListener('change',draw);$('mapToggle').addEventListener('change',draw);$('labels').addEventListener('change',draw);
$('json').addEventListener('click',()=>toJson(graph,fileStem()+'.json'));
$('report').addEventListener('click',()=>toJson(report,fileStem()+'-Validierung.json'));
$('geographyDownload').addEventListener('click',()=>toJson(geography,'SeeFahndung-Geografie-v1.1.0.json'));
$('stations').addEventListener('click',()=>{const rows=['Nr;Name;Sektor;E_LV95;N_LV95;Verkehrsmittel;Datenquelle',...graph.nodes.map(n=>[n.id,csv(n.name),csv(n.sector),...n.coords_lv95,csv(n.available_modes.join('/')),csv(source.nodes.find(s=>s.id===n.id)?.source||'')].join(';'))];download(new Blob(['\uFEFF'+rows.join('\r\n')],{type:'text/csv;charset=utf-8'}),fileStem()+'-Stationen.csv')});
$('pdf').addEventListener('click',()=>doExport('pdf'));$('svg').addEventListener('click',()=>doExport('svg'));
$('import').addEventListener('change',async e=>{const file=e.target.files[0];if(!file||busy||!source)return;try{if(file.size>2e6)throw Error('JSON-Datei zu gross.');const g=JSON.parse(await file.text());validateAndDraw(g)}catch(err){status('graphStatus','Import abgelehnt: '+err.message,'error')}finally{e.target.value=''}});
$('stationSearch').addEventListener('input',findStations);
const setZoom=z=>{zoom=Math.max(1,Math.min(4,z));$('board').style.width=(zoom*100)+'%';$('fit').textContent=zoom===1?'Einpassen':Math.round(zoom*100)+' %'};
$('zoomIn').addEventListener('click',()=>setZoom(zoom*1.4));$('zoomOut').addEventListener('click',()=>setZoom(zoom/1.4));$('fit').addEventListener('click',()=>setZoom(1));
$('helpButton').addEventListener('click',()=>$('help').showModal());$('closeHelp').addEventListener('click',()=>$('help').close());
try{[source,matrix,geography]=await Promise.all(['data/network-source.json','data/velo-matrix.json','data/geography.json'].map(json));$('build').disabled=false;build()}catch(e){status('graphStatus','Start fehlgeschlagen: '+e.message+' · Bitte über GitHub Pages oder einen lokalen Webserver öffnen.','error')}
