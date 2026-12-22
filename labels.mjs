// Shared paper-mm collision-safe text placement for editor, SVG & PDF.
import {worldToPaper,inside,intersect,capsuleBounds,OUTER,frameBounds} from './core.mjs?v=2.4.0';
import {textWidth} from './pdf.mjs?v=2.4.0';
const cellSize=16;
class Index{
 constructor(){this.cells=new Map}
 keys(b){const out=[];for(let i=Math.floor(b[0]/cellSize);i<=Math.floor(b[2]/cellSize);i++)for(let j=Math.floor(b[1]/cellSize);j<=Math.floor(b[3]/cellSize);j++)out.push(i+':'+j);return out}
 add(b,segment=null){const v={b,segment};for(const k of this.keys(b)){if(!this.cells.has(k))this.cells.set(k,[]);this.cells.get(k).push(v)}}
 hits(b){const tested=new Set;for(const k of this.keys(b))for(const v of this.cells.get(k)||[]){if(tested.has(v))continue;tested.add(v);if(!intersect(b,v.b))continue;if(!v.segment||segmentRect(v.segment,b,2.1))return true}return false}
}
function segmentRect([a,b],r,pad){const x0=r[0]-pad,y0=r[1]-pad,x1=r[2]+pad,y1=r[3]+pad;let lo=0,hi=1;const dx=b[0]-a[0],dy=b[1]-a[1];for(const [p,q] of [[-dx,a[0]-x0],[dx,x1-a[0]],[-dy,a[1]-y0],[dy,y1-a[1]]]){if(Math.abs(p)<1e-10){if(q<0)return false;continue}const t=q/p;if(p<0)lo=Math.max(lo,t);else hi=Math.min(hi,t);if(lo>hi)return false}return true}
function labelBox(p,t,size,bold){const w=Math.max(textWidth(t,size,bold)*1.16,size*.55)+2.2;return [p[0]-w/2,p[1]-size*1.04-1,p[0]+w/2,p[1]+size*.35+1]}
function findSpace(p,t,size,bold,index,frame,radius){const tryAt=q=>{const box=labelBox(q,t,size,bold);return box[0]>=1&&box[1]>=1&&box[2]<=frame.width-1&&box[3]<=frame.height-6&&!index.hits(box)?{p:q,box}:null};
 let found=tryAt(p);if(found)return found;
 for(let r=3;r<=radius;r+=3){const steps=Math.max(8,Math.ceil(2*Math.PI*r/5));for(let i=0;i<steps;i++){const a=-Math.PI/2+i*2*Math.PI/steps;found=tryAt([p[0]+r*Math.cos(a),p[1]+r*Math.sin(a)]);if(found)return found}}return null
}
export function layoutLabels(project,layouts,auto=[],options={}){
 const {frame:f,settings}=project,b=frameBounds(f),index=new Index,placed=[],hidden=[],hiddenStations=[];
 for(const n of project.nodes)index.add(capsuleBounds(worldToPaper(n.coord,f),n,OUTER/2+1.4));
 for(const l of layouts)for(const path of [l.points,...l.access])for(let i=1;i<path.length;i++){const a=path[i-1],z=path[i];index.add([Math.min(a[0],z[0])-2.1,Math.min(a[1],z[1])-2.1,Math.max(a[0],z[0])+2.1,Math.max(a[1],z[1])+2.1],[a,z])}
 if(settings.legend||settings.rounds){const w=Math.min(92,f.width*.33),h=(settings.legend?38:0)+(settings.rounds?28:0)+8,x=(settings.legendCorner||'tl').endsWith('r')?f.width-w-4:4,y=(settings.legendCorner||'tl').startsWith('b')?f.height-h-7:4;index.add([x-1,y-1,x+w+1,y+h+1])}
 const add=(t,p,size,bold,italic,kind,id,radius)=>{
  if(!t)return;const q=findSpace(p,t,size,bold,index,f,radius);if(!q){if(kind==='custom')hidden.push(id);if(kind==='station')hiddenStations.push(id);return}
  index.add(q.box);placed.push({text:t,x:q.p[0],y:q.p[1],size,bold,italic,kind,id,box:q.box,offset:Math.hypot(q.p[0]-p[0],q.p[1]-p[1]),fill:kind==='custom'?'#34464A':bold?'#4A4A4A':'#5E665E'})
 };
 for(const l of project.labels||[])add(l.text,worldToPaper(l.coord,f),l.size,l.bold,false,'custom',l.id,60);
 if(settings.showNames)for(const n of project.nodes){if((project.labels||[]).some(l=>l.missionNodeId===n.id&&placed.some(v=>v.kind==='custom'&&v.id===l.id)))continue;const p=worldToPaper(n.coord,f),bb=capsuleBounds(p,n);add(n.name,[p[0],bb[3]+5],3.1,true,false,'station',n.id,settings.missionPrint?60:24)}
 if(settings.autoLabels!==false&&options.showAuto!==false)for(const [t,kind,x,y] of [...auto].sort((a,b)=>b[1]-a[1])){
  if(placed.length>1000||!inside([x,y],b))continue;
  const major=kind>=52||kind===12;if(settings.printStyle!=='detail'&&!major||f.scale>100000&&kind<52||f.scale>30000&&!major&&kind!==34)continue;
  if((project.labels||[]).some(l=>l.text.toLocaleLowerCase()===t.toLocaleLowerCase()))continue;
  add(major?t.toUpperCase():t,worldToPaper([x,y],f),major?4.1:2.7,major,!major,'auto',null,major?15:6)
 }
 return {placed,hidden,hiddenStations};
}
