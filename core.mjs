// Grossfahndung editor — all coordinates in metres (LV95), all print sizes in mm.
export const MODES={ship:{label:'Schiff',color:'#0072CE',short:'S'},train:{label:'Bahn',color:'#E30613',short:'Z'},bus:{label:'Bus',color:'#00A859',short:'B'},velo:{label:'Velo',color:'#FFD500',short:'V'},black:{label:'Black Ticket',color:'#1A1A1A',short:'X'}};
export const ORDER=['ship','train','bus','velo','black'];
export const INNER=12, RING=1.5, OUTER=INNER+2*RING, MIN_SPACE=OUTER+.5;
export const PAPER={A0:[1189,841],A1:[841,594],A2:[594,420],A3:[420,297],A4:[297,210]};
export const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
export const round=(x,n=2)=>+x.toFixed(n);
export const validCoord=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)&&p[0]>2350000&&p[0]<3000000&&p[1]>950000&&p[1]<1400000;
export const defaultFrame=()=>({center:[2692880,1232295],width:1189,height:841,paper:'A0',scale:15000,locked:false});
export const newProject=()=>({version:2,title:'Grossfahndung – meine Karte',frame:defaultFrame(),nodes:[],edges:[],labels:[],nextLabelId:1,nextId:1,settings:{legend:true,rounds:true,showNames:false,autoLabels:true,printStyle:'reduced'}});
export function validateFrame(f){if(!f||!validCoord(f.center)||!Number.isFinite(f.width)||!Number.isFinite(f.height)||f.width<50||f.height<50||f.width>5000||f.height>5000||!Number.isFinite(f.scale)||f.scale<500||f.scale>2000000)throw Error('Ungültiges Format, Zentrum oder Massstab.');return f}
export function frameBounds(f){const u=f.scale/1000;return [f.center[0]-f.width*u/2,f.center[1]-f.height*u/2,f.center[0]+f.width*u/2,f.center[1]+f.height*u/2]}
export function worldToPaper(p,f){const b=frameBounds(f),s=1000/f.scale;return [(p[0]-b[0])*s,(b[3]-p[1])*s]}
export function paperToWorld(p,f){const b=frameBounds(f),s=f.scale/1000;return [b[0]+p[0]*s,b[3]-p[1]*s]}
export function viewBounds(v,f){const a=paperToWorld([v.x,v.y+v.h],f),b=paperToWorld([v.x+v.w,v.y],f);return [...a,...b]}
export function intersect(a,b){return a[0]<=b[2]&&a[2]>=b[0]&&a[1]<=b[3]&&a[3]>=b[1]}
export function geometryBounds(flat){let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;for(let i=0;i<flat.length;i+=2){x0=Math.min(x0,flat[i]);x1=Math.max(x1,flat[i]);y0=Math.min(y0,flat[i+1]);y1=Math.max(y1,flat[i+1])}return [x0,y0,x1,y1]}
export function inside(p,b){return p[0]>=b[0]&&p[0]<=b[2]&&p[1]>=b[1]&&p[1]<=b[3]}
// Capsule in print-mm. The diameter perpendicular to the long axis is ALWAYS 12 mm inside.
// Stretch stores only the half-length of the straight part, not the total width.
export const MAX_STRETCH=45, ROW_MM=30;
export function shapeOf(n){const extra=Number(n?.stretch_mm),angle=Number(n?.angle_deg);return {half:Number.isFinite(extra)?Math.max(0,Math.min(MAX_STRETCH,extra)):0,angle:Number.isFinite(angle)?((angle%180)+180)%180:0}}
export function capsuleAxis(p,n){const {half,angle}=shapeOf(n),a=angle*Math.PI/180,x=half*Math.cos(a),y=half*Math.sin(a);return [[p[0]-x,p[1]-y],[p[0]+x,p[1]+y]]}
export function capsuleBounds(p,n,r=OUTER/2){const [a,b]=capsuleAxis(p,n);return [Math.min(a[0],b[0])-r,Math.min(a[1],b[1])-r,Math.max(a[0],b[0])+r,Math.max(a[1],b[1])+r]}
export function capsuleDistance(p,center,n){const [a,b]=capsuleAxis(center,n);return projection(p,a,b).d}
export function segmentDistance(a,b,c,d){const u=[b[0]-a[0],b[1]-a[1]],v=[d[0]-c[0],d[1]-c[1]],w=[c[0]-a[0],c[1]-a[1]],cross=(x,y)=>x[0]*y[1]-x[1]*y[0],D=cross(u,v);
 if(Math.abs(D)>1e-10){const t=cross(w,v)/D,k=cross(w,u)/D;if(t>=0&&t<=1&&k>=0&&k<=1)return 0}
 return Math.min(projection(a,c,d).d,projection(b,c,d).d,projection(c,a,b).d,projection(d,a,b).d)
}
export function capsuleRay(n,r,direction){const {half,angle}=shapeOf(n),a=direction-angle*Math.PI/180,x=Math.abs(Math.cos(a)),y=Math.abs(Math.sin(a));if(!half)return r;if(y>1e-9&&r*x/y<=half)return r/y;return half*x+Math.sqrt(Math.max(0,r*r-half*half*y*y))}
export function capsuleLocalPoint(half,r,s){const L=4*half+2*Math.PI*r;s=((s%L)+L)%L;const c=Math.PI*r;if(s<half)return [s,-r];s-=half;if(s<c){const a=-Math.PI/2+s/r;return [half+r*Math.cos(a),r*Math.sin(a)]}s-=c;if(s<2*half)return [half-s,r];s-=2*half;if(s<c){const a=Math.PI/2+s/r;return [-half+r*Math.cos(a),r*Math.sin(a)]}s-=c;return [-half+s,-r]}
export function capsulePoint(center,n,r,s){const {half,angle}=shapeOf(n),p=capsuleLocalPoint(half,r,s),a=angle*Math.PI/180,c=Math.cos(a),si=Math.sin(a);return [center[0]+c*p[0]-si*p[1],center[1]+si*p[0]+c*p[1]]}
export function capsuleArc(center,n,r,start,end,step=.35){const N=Math.max(1,Math.ceil(Math.abs(end-start)/step));return Array.from({length:N+1},(_,i)=>capsulePoint(center,n,r,start+(end-start)*i/N))}
export function numbering(project){const nodes=project.nodes.map(n=>({n,p:worldToPaper(n.coord,project.frame)})).sort((a,b)=>a.p[1]-b.p[1]||a.p[0]-b.p[0]||a.n.id-b.n.id),map=new Map;let i=0,num=1;
 while(i<nodes.length){let j=i+1;while(j<nodes.length&&nodes[j].p[1]-nodes[i].p[1]<ROW_MM)j++;const row=nodes.slice(i,j).sort((a,b)=>a.p[0]-b.p[0]||a.p[1]-b.p[1]||a.n.id-b.n.id);for(const x of row)map.set(x.n.id,num++);i=j}return map
}
export function renumber(project){const map=numbering(project);for(const n of project.nodes)n.number=map.get(n.id);return map}
export function placementProblem(project,coord,ignore=null,shape=null){const f=project.frame,p=worldToPaper(coord,f),own=shape||project.nodes.find(n=>n.id===ignore)||{},b=capsuleBounds(p,own);if(!validCoord(coord)||b[0]<0||b[1]<0||b[2]>f.width||b[3]>f.height)return 'Spielfeld muss mit dem gesamten Ring innerhalb des Druckausschnitts liegen.';const [a,z]=capsuleAxis(p,own);const near=project.nodes.find(n=>{if(n.id===ignore)return false;const [c,d]=capsuleAxis(worldToPaper(n.coord,f),n);return segmentDistance(a,z,c,d)<MIN_SPACE-1e-6});return near?'Zu nah bei Spielfeld '+(near.number||near.id)+' – mindestens 0,5 mm Abstand zwischen den Aussenrändern.':null}
export function createNode(project,coord,modes,name=''){if(!project.frame.locked)throw Error('Zuerst den Kartenausschnitt fixieren.');const why=placementProblem(project,coord);if(why)throw Error(why);const m=ORDER.filter(k=>modes.includes(k));if(!m.length)throw Error('Mindestens ein Verkehrsmittel wählen.');const id=project.nextId++;const n={id,name:String(name||'').slice(0,90),coord:coord.map(v=>round(v)),modes:m};project.nodes.push(n);renumber(project);return n}
export function edgeKey(a,b,m){return [Math.min(a,b),Math.max(a,b),m].join('-')}
export function canConnect(p,a,b,m){if(a===b)return 'Start und Ziel müssen verschieden sein.';const x=p.nodes.find(n=>n.id===a),y=p.nodes.find(n=>n.id===b);if(!x||!y||!x.modes.includes(m)||!y.modes.includes(m))return 'Beide Spielfelder benötigen das Verkehrsmittel '+(MODES[m]?.label||m)+'.';if(p.edges.some(e=>e.id===edgeKey(a,b,m)))return 'Diese Verbindung gibt es bereits.';return null}
export function importProject(p){if(p?.version!==2||!Array.isArray(p.nodes)||!Array.isArray(p.edges))throw Error('Keine Grossfahndung-Projektdatei v2.');validateFrame(p.frame);const ids=new Set;for(const n of p.nodes){if(!Number.isInteger(n.id)||n.id<1||ids.has(n.id)||!validCoord(n.coord)||!Array.isArray(n.modes)||!n.modes.length||n.modes.some(m=>!MODES[m]))throw Error('Ungültiges Spielfeld.');ids.add(n.id);n.name=String(n.name||'').slice(0,90);n.modes=ORDER.filter(m=>n.modes.includes(m));const shape=shapeOf(n);n.stretch_mm=shape.half;n.angle_deg=shape.angle}
 const keys=new Set;for(const e of p.edges){if(!ids.has(e.a)||!ids.has(e.b)||e.a===e.b||!MODES[e.mode]||!p.nodes.find(n=>n.id===e.a).modes.includes(e.mode)||!p.nodes.find(n=>n.id===e.b).modes.includes(e.mode)||e.id!==edgeKey(e.a,e.b,e.mode)||keys.has(e.id)||!Array.isArray(e.via)||e.via.some(v=>!validCoord(v))||!Array.isArray(e.geometry)||e.geometry.some(v=>!validCoord(v))||e.geometry.length>200000||(e.status==='ok'&&e.geometry.length<2))throw Error('Ungültige Route.');keys.add(e.id)}
 p.nextId=Math.max(Number(p.nextId)||1,1,...[...ids].map(i=>i+1));p.settings={legend:true,rounds:true,showNames:false,autoLabels:true,printStyle:'detail',...p.settings};if(p.settings.printStyle==='minimal')p.settings.printStyle='reduced';if(!['detail','reduced'].includes(p.settings.printStyle))p.settings.printStyle='detail';const labelIds=new Set; p.labels=(Array.isArray(p.labels)?p.labels:[]).filter(l=>l&&validCoord(l.coord)&&Number.isInteger(l.id)&&l.id>0&&!labelIds.has(l.id)&&(labelIds.add(l.id),true)).map(l=>({id:l.id,coord:l.coord,text:String(l.text||'').trim().slice(0,80),size:Math.max(2.5,Math.min(12,Number(l.size)||4.5)),bold:l.bold!==false,...(l.missionNodeId===0||ids.has(l.missionNodeId)?{missionNodeId:l.missionNodeId}:{})})).filter(l=>l.text);p.nextLabelId=Math.max(Number(p.nextLabelId)||1,1,...p.labels.map(l=>l.id+1));p.title=String(p.title||'Grossfahndung').replace(/^SeeFahndung(?=$|\s|[-–])/i,'Grossfahndung').slice(0,100);renumber(p);return p}
export function analyze(p,players=4){const counts=Object.fromEntries(ORDER.map(m=>[m,p.nodes.filter(n=>n.modes.includes(m)).length]));const publicEdges=p.edges.filter(e=>e.status==='ok'&&e.mode!=='black');const getComponents=(nodes,edges)=>{const parent=new Map(nodes.map(n=>[n.id,n.id]));const root=x=>{while(parent.get(x)!==x)x=parent.get(x);return x};for(const e of edges){const a=root(e.a),b=root(e.b);if(a!==b)parent.set(a,b)}return new Set(nodes.map(n=>root(n.id))).size};
 // Count distinct reachable fields, not parallel coloured lanes to the same field.
 const degree=new Map(p.nodes.map(n=>[n.id,new Set()]));const degreeV=new Map(p.nodes.filter(n=>n.modes.includes('velo')).map(n=>[n.id,new Set()]));
 const used=new Map(p.nodes.map(n=>[n.id,new Set()]));
 for(const e of p.edges.filter(e=>e.status==='ok')){used.get(e.a)?.add(e.mode);used.get(e.b)?.add(e.mode)}
 for(const e of publicEdges){degree.get(e.a)?.add(e.b);degree.get(e.b)?.add(e.a);if(e.mode==='velo'){degreeV.get(e.a)?.add(e.b);degreeV.get(e.b)?.add(e.a)}}
 const publicDeadEnds=p.nodes.filter(n=>degree.get(n.id).size===1).map(n=>n.id);
 const unusedModes=p.nodes.flatMap(n=>n.modes.filter(m=>!used.get(n.id).has(m)).map(mode=>({id:n.id,mode})));
 const target=Math.max(30,Math.min(160,Math.round((Number(players)||4)*18)));const targets={ship:Math.round(target*.06),train:Math.round(target*.13),bus:Math.round(target*.35),velo:target,black:Math.round(target*.08)};
 const collisions=p.nodes.filter(n=>placementProblem(p,n.coord,n.id)).map(n=>n.id);const incomplete=p.edges.filter(e=>e.status!=='ok').length;
 return {counts,target,targets,remaining:Math.max(0,target-p.nodes.length),components:p.nodes.length?getComponents(p.nodes,publicEdges):0,isolated:p.nodes.filter(n=>!degree.get(n.id).size).map(n=>n.id),publicDeadEnds,unusedModes,deadEnds:[...degreeV].filter(([_,d])=>d.size<2).map(([id])=>id),collisions,incomplete,edges:publicEdges.length}
}
export function projection(p,a,b){const dx=b[0]-a[0],dy=b[1]-a[1],d=dx*dx+dy*dy;const t=d?Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/d)):0;const coord=[a[0]+dx*t,a[1]+dy*t];return {coord,t,d:dist(p,coord)}}
export function pathDistance(path){let n=0;for(let i=1;i<path.length;i++)n+=dist(path[i-1],path[i]);return n}
export function nearestOnPath(p,path){let best=null;for(let i=1;i<path.length;i++){const q=projection(p,path[i-1],path[i]);if(!best||q.d<best.d)best={...q,index:i-1};}return best}
export function lv95ToWgs(p){const y=(p[0]-2600000)/1e6,x=(p[1]-1200000)/1e6;return {lon:(2.6779094+4.728982*y+.791484*y*x+.1306*y*x*x-.0436*y*y*y)*100/36,lat:(16.9023892+3.238272*x-.270978*y*y-.002528*x*x-.0447*y*y*x-.014*x*x*x)*100/36}}
export function wgsToLv95(lat,lon){const a=(lat*3600-169028.66)/10000,b=(lon*3600-26782.5)/10000;return [2600072.37+211455.93*b-10938.51*b*a-.36*b*a*a-44.54*b*b*b,1200147.07+308807.95*a+3745.25*b*b+76.63*a*a-194.56*b*b*a+119.79*a*a*a]}
