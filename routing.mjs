import {dist,projection,pathDistance,geometryBounds,intersect,lv95ToWgs,wgsToLv95,inside,nearestOnPath} from './core.mjs?v=2.1.0';
import {loadTiles,getJSON} from './data.mjs?v=2.1.0';
export class Heap{constructor(){this.a=[]}push(v){const a=this.a;let i=a.length;a.push(v);while(i){let p=(i-1)>>1;if(a[p][0]<=v[0])break;a[i]=a[p];i=p}a[i]=v}pop(){const a=this.a,r=a[0],v=a.pop();if(a.length){let i=0;while(i*2+1<a.length){let j=i*2+1;if(j+1<a.length&&a[j+1][0]<a[j][0])j++;if(a[j][0]>=v[0])break;a[i]=a[j];i=j}a[i]=v}return r}get size(){return this.a.length}}
export function modeRoadAllowed(c,mode){return mode==='bus'?c!==311:c!==311&&![201,202,203,301,302,303].includes(c)}
export function buildNetwork(features,{mode,bounds}={}){const points=[],adj=[],lookup=new Map,segments=[];const add=p=>{const k=p.join(',');let i=lookup.get(k);if(i===undefined){i=points.length;points.push(p);adj.push([]);lookup.set(k,i)}return i};
 for(const f of features){if((mode==='velo'||mode==='bus')&&!modeRoadAllowed(f[1],mode))continue;if(bounds&&!intersect(bounds,geometryBounds(f[2])))continue;const a=f[2];let prev=-1;for(let i=0;i<a.length;i+=2){const p=[a[i],a[i+1]],id=add(p);if(prev>=0&&prev!==id){const d=dist(points[prev],p);if(d>0){adj[prev].push([id,d]);adj[id].push([prev,d]);segments.push({a:prev,b:id,d})}}prev=id}}
 return {points,adj,segments}}
export function snapNetwork(g,p,maxDist=650){let best=null;for(const s of g.segments){const a=g.points[s.a],b=g.points[s.b];if(Math.max(a[0],b[0])+maxDist<p[0]||Math.min(a[0],b[0])-maxDist>p[0]||Math.max(a[1],b[1])+maxDist<p[1]||Math.min(a[1],b[1])-maxDist>p[1])continue;const q=projection(p,a,b);if(q.d<=maxDist&&(!best||q.d<best.distance))best={...q,...s,distance:q.d}}return best}
export function shortestNetwork(g,a,b,maxSnap=650){
 const s=snapNetwork(g,a,maxSnap),t=snapNetwork(g,b,maxSnap);if(!s||!t)throw Error('Punkt oder Wegmarke zu weit vom zugehörigen Verkehrsnetz entfernt ('+maxSnap+' m).');
 const N=g.points.length,goal=N+1,start=N,coords=i=>i===start?s.coord:i===goal?t.coord:g.points[i],ds=new Float64Array(N+2).fill(Infinity),pre=new Int32Array(N+2).fill(-1),q=new Heap;
 const linksS=[[s.a,s.t*s.d],[s.b,(1-s.t)*s.d]],linksT=new Map([[t.a,t.t*t.d],[t.b,(1-t.t)*t.d]]);
 if(s.a===t.a&&s.b===t.b||s.a===t.b&&s.b===t.a)linksS.push([goal,dist(s.coord,t.coord)]);
 ds[start]=0;q.push([dist(s.coord,t.coord),start,0]);
 while(q.size){const [,u,cost]=q.pop();if(cost!==ds[u])continue;if(u===goal)break;const links=u===start?linksS:g.adj[u];for(const [v,w]of links){let d=cost+w;if(d<ds[v]){ds[v]=d;pre[v]=u;q.push([d+dist(coords(v),t.coord),v,d])}}if(linksT.has(u)){const d=cost+linksT.get(u);if(d<ds[goal]){ds[goal]=d;pre[goal]=u;q.push([d,goal,d])}}}
 if(!Number.isFinite(ds[goal]))throw Error('Kein zusammenhängender Weg im gewählten Verkehrsnetz. Setze einen passenden Zwischenpunkt oder verschiebe das Spielfeld.');
 const path=[];for(let u=goal;u!==-1;u=pre[u]){path.push(coords(u));if(u===start)break}path.reverse();
 return {geometry:dedup(path),snaps:[s.coord,t.coord],distance:ds[goal]}
}
const dedup=p=>p.filter((q,i)=>i===0||dist(q,p[i-1])>.001);
function decodePolyline(s){let lat=0,lon=0,pos=0,pts=[];while(pos<s.length){let v=0,k=0,c;do{c=s.charCodeAt(pos++)-63;v|=(c&31)<<k;k+=5}while(c>=32&&pos<s.length);lat+=(v&1)?~(v>>1):(v>>1);v=0;k=0;do{c=s.charCodeAt(pos++)-63;v|=(c&31)<<k;k+=5}while(c>=32&&pos<s.length);lon+=(v&1)?~(v>>1):(v>>1);pts.push(wgsToLv95(lat/1e6,lon/1e6))}return pts}
export async function detailedRoad(anchors,mode,signal){
 const costing=mode==='velo'?'bicycle':'auto';
 const req={locations:anchors.map((p,i)=>({...lv95ToWgs(p),type:i===0||i===anchors.length-1?'break':'break'})),costing,units:'kilometers',costing_options:{[costing]:{shortest:true,...(mode==='velo'?{use_roads:.25,use_hills:1}: {})}},directions_options:{units:'kilometers'}};
 const timeout=AbortSignal.timeout?AbortSignal.timeout(13000):undefined;
 const sig=signal&&timeout&&AbortSignal.any?AbortSignal.any([signal,timeout]):signal||timeout;
 const r=await fetch('https://valhalla1.openstreetmap.de/route?json='+encodeURIComponent(JSON.stringify(req)),{signal:sig});
 if(!r.ok)throw Error('Detailliertes OSM-Routing nicht erreichbar (HTTP '+r.status+').');
 const d=await r.json(),legs=d.trip?.legs||[];if(legs.length!==anchors.length-1)throw Error('Keine vollständige OSM-Route gefunden.');
 let geometry=[],snaps=[];for(let i=0;i<legs.length;i++){let path=decodePolyline(legs[i].shape||'');if(path.length<2||dist(anchors[i],path[0])>650||dist(anchors[i+1],path.at(-1))>650)throw Error('Punkt zu weit vom Strassennetz entfernt.');if(i===0)snaps.push(path[0]);else if(dist(geometry.at(-1),path[0])>8)throw Error('OSM-Route ist an der Wegmarke nicht zusammenhängend.');geometry.push(...path);snaps.push(path.at(-1))}
 return {geometry:dedup(geometry),snaps,source:'OSM / Valhalla · kürzeste Route (Profil '+(mode==='velo'?'Velo':'Strasse')+')',distance:pathDistance(geometry)}
}
const bboxFor=(pts,pad)=>{const f=pts.flat();const b=geometryBounds(f);return [b[0]-pad,b[1]-pad,b[2]+pad,b[3]+pad]};
async function localRoute(anchors,mode,signal){
 let geometry=[],snaps=[],distance=0;
 for(let i=1;i<anchors.length;i++){if(signal?.aborted)throw new DOMException('Abgebrochen','AbortError');const a=anchors[i-1],b=anchors[i];let route,last;
  for(const factor of [1,2.5]){const pad=Math.min(60000,Math.max(6000,dist(a,b)*.3)*factor),bb=bboxFor([a,b],pad);const cat=mode==='train'?'rail':mode==='ship'?'ship':'road';const features=cat==='road'?(await loadTiles(bb,['road'])).road:(await getJSON('network.json.gz'))[cat];const g=buildNetwork(features,{mode,bounds:bb});
   try{route=shortestNetwork(g,a,b,mode==='ship'?800:mode==='train'?900:650);break}catch(e){last=e}
  }
  if(!route)throw last;
  if(!geometry.length)snaps.push(route.snaps[0]);else if(dist(geometry.at(-1),route.geometry[0])>2)throw Error('Netz ist an Wegmarke nicht zusammenhängend.');
  geometry.push(...route.geometry);snaps.push(route.snaps[1]);distance+=route.distance
 }
 return {geometry:dedup(geometry),snaps,distance,source:'swissTLMRegio 2026 · kürzester Netzpfad'+(['bus','velo'].includes(mode)?' (generalisiertes Strassennetz)':'')}
}
function inRing(p,flat){let c=false;for(let i=0,j=flat.length-2;i<flat.length;j=i,i+=2){const x=flat[i],y=flat[i+1],xx=flat[j],yy=flat[j+1];if(((y>p[1])!==(yy>p[1]))&&p[0]<(xx-x)*(p[1]-y)/(yy-y)+x)c=!c}return c}
const inPoly=(p,rings)=>inRing(p,rings[0])&&!rings.slice(1).some(r=>inRing(p,r));
export function lakeSnap(p,rings){
 if(inPoly(p,rings))return {coord:p,d:0};
 let best=null;for(const ring of rings)for(let i=0,j=ring.length-2;i<ring.length;j=i,i+=2){const q=projection(p,[ring[j],ring[j+1]],[ring[i],ring[i+1]]);if(!best||q.d<best.d)best=q}
 if(!best)return null;let out=null;
 for(const r of [2,5,10,20,40]){for(let i=0;i<32;i++){const a=i*Math.PI/16,c=[best.coord[0]+r*Math.cos(a),best.coord[1]+r*Math.sin(a)],d=dist(c,p);if(inPoly(c,rings)&&(!out||d<out.d))out={coord:c,d}}if(out)return out}return null
}
function segmentWater(a,b,rings,step=12){const n=Math.max(1,Math.ceil(dist(a,b)/step));for(let i=0;i<=n;i++){const t=i/n;if(!inPoly([a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t],rings))return false}return true}
export function waterPath(a,b,rings,{maxAccess=2500,aa=lakeSnap(a,rings),bb=lakeSnap(b,rings),resolution=25}={}){
 if(!aa||!bb||aa.d>maxAccess||bb.d>maxAccess)throw Error('Beide Punkte müssen in Reichweite desselben Gewässers liegen.');
 const s=aa.coord,t=bb.coord;if(segmentWater(s,t,rings))return {geometry:[s,t],snaps:[s,t],distance:dist(s,t)};
 const bounds=geometryBounds(rings[0]),d=dist(s,t),pad=Math.max(1600,d*.5);let box=[Math.max(bounds[0],Math.min(s[0],t[0])-pad),Math.max(bounds[1],Math.min(s[1],t[1])-pad),Math.min(bounds[2],Math.max(s[0],t[0])+pad),Math.min(bounds[3],Math.max(s[1],t[1])+pad)];const cell=Math.max(resolution,Math.sqrt((box[2]-box[0])*(box[3]-box[1])/(resolution<25?200000:65000)));const W=Math.ceil((box[2]-box[0])/cell)+1,H=Math.ceil((box[3]-box[1])/cell)+1,total=W*H,xy=i=>[box[0]+i%W*cell,box[1]+Math.floor(i/W)*cell];const valid=new Int8Array(total).fill(-1),isWater=i=>{if(valid[i]===-1)valid[i]=inPoly(xy(i),rings)?1:0;return valid[i]===1};
 function nearest(p){const x=Math.round((p[0]-box[0])/cell),y=Math.round((p[1]-box[1])/cell);let best=-1,dd=Infinity;for(let dy=-5;dy<=5;dy++)for(let dx=-5;dx<=5;dx++){let xx=x+dx,yy=y+dy,i=yy*W+xx;if(xx<0||xx>=W||yy<0||yy>=H||!isWater(i))continue;const a=xy(i),z=dist(p,a);if(z<dd&&segmentWater(p,a,rings,8)){dd=z;best=i}}return best}
 const start=nearest(s),end=nearest(t);if(start<0||end<0)throw Error('Kein sicherer Zugang zur Wasserfläche. Punkt näher am Wasser setzen.');
 const ds=new Float64Array(total).fill(Infinity),pre=new Int32Array(total).fill(-1),q=new Heap;ds[start]=0;q.push([dist(xy(start),xy(end)),start,0]);
 while(q.size){const [,u,c]=q.pop();if(c!==ds[u])continue;if(u===end)break;let x=u%W,y=Math.floor(u/W);for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){if(!dx&&!dy)continue;const xx=x+dx,yy=y+dy,v=yy*W+xx;if(xx<0||xx>=W||yy<0||yy>=H||!isWater(v)||!segmentWater(xy(u),xy(v),rings,Math.min(10,cell/4)))continue;const n=c+cell*Math.hypot(dx,dy);if(n<ds[v]){ds[v]=n;pre[v]=u;q.push([n+dist(xy(v),xy(end)),v,n])}}}
 if(!Number.isFinite(ds[end]))throw Error('Keine Wasserroute ohne Landquerung gefunden. Setze Wegmarken auf dem Wasser.');
 const raw=[t];for(let u=end;u>=0;u=pre[u]){raw.push(xy(u));if(u===start)break}raw.push(s);raw.reverse();
 const path=[raw[0]];for(let i=0;i<raw.length-1;){let j=Math.min(raw.length-1,i+80);while(j>i+1&&!segmentWater(raw[i],raw[j],rings,7))j--;path.push(raw[j]);i=j}return {geometry:dedup(path),snaps:[s,t],distance:pathDistance(path)}
}
// Water routes are not restricted to timetabled piers. Selected game points
// define the ends, the lake polygon defines the safe navigable geometry.
async function waterRoute(anchors,{maxAccess=2500,mode='ship',signal}={}){
 const bb=bboxFor(anchors,maxAccess+500),g=await loadTiles(bb,['water']);
 const candidates=g.water.map(f=>{const bounds=geometryBounds(f[1][0]);if(!anchors.every(p=>p[0]>=bounds[0]-maxAccess&&p[0]<=bounds[2]+maxAccess&&p[1]>=bounds[1]-maxAccess&&p[1]<=bounds[3]+maxAccess))return null;const snaps=anchors.map(p=>lakeSnap(p,f[1]));return {rings:f[1],snaps,cost:snaps.reduce((n,p)=>n+(p?.d??Infinity),0)}}).filter(c=>c&&c.snaps.every(p=>p&&p.d<=maxAccess)).sort((a,b)=>a.cost-b.cost);
 let last;
 for(const c of candidates){let geometry=[],snaps=[],distance=0;
  try{
   for(let i=1;i<anchors.length;i++){if(signal?.aborted)throw new DOMException('Abgebrochen','AbortError');let r;try{r=waterPath(anchors[i-1],anchors[i],c.rings,{maxAccess,aa:c.snaps[i-1],bb:c.snaps[i]})}catch(e){r=waterPath(anchors[i-1],anchors[i],c.rings,{maxAccess,aa:c.snaps[i-1],bb:c.snaps[i],resolution:12})}
    if(i===1)snaps.push(r.snaps[0]);geometry.push(...r.geometry);snaps.push(r.snaps[1]);distance+=r.distance;
   }
   if(geometry.length<2||distance<1)continue;
   return {geometry:dedup(geometry),snaps,distance,networkKind:'water',source:'swisstopo · freie Wasserroute ('+(mode==='ship'?'Schiff':'Black Ticket')+')'}
  }catch(e){last=e;if(signal?.aborted)throw e}
 }
 throw last||Error('Keine gemeinsame Wasserfläche in Reichweite der gewählten Spielfelder. Setze die Punkte näher ans Ufer.')
}
const accessCost=(r,anchors)=>r.snaps.reduce((sum,p,i)=>sum+dist(p,anchors[i]),0);
async function shipRoute(anchors,signal){
 // Real course preferred only if the chosen endpoints/waymarks actually
 // match the course. Otherwise calculate a free route over the lake.
 let official=null;
 try{official=await localRoute(anchors,'ship',signal)}catch(e){if(signal?.aborted)throw e}
 if(official&&official.distance<=pathDistance(anchors)*1.6&&official.snaps.every((p,i)=>dist(p,anchors[i])<=95))return {...official,networkKind:'water'};
 try{
  const r=await waterRoute(anchors,{mode:'ship',maxAccess:2500,signal});
  // Existing course is acceptable if it starts near selected points and is
  // reasonably direct; arbitrary shores/waymarks must use the water geometry.
  if(official&&official.snaps.every((p,i)=>dist(p,anchors[i])<=180)&&official.distance<=r.distance*1.4)return {...official,networkKind:'water'};
  return {...r,notice:'Freie Schiffsverbindung über die Wasserfläche.'}
 }catch(e){if(signal?.aborted)throw e;if(official)return {...official,networkKind:'water'};throw e}
}
async function roadRoute(anchors,mode,detailed,signal){
 if(detailed){try{return {...await detailedRoad(anchors,mode,signal),networkKind:'road'}}catch(e){if(signal?.aborted)throw e;const local=await localRoute(anchors,mode,signal);return {...local,networkKind:'road',notice:'Online-Wege nicht verfügbar; amtliches Regio-Netz verwendet.'}}}
 return {...await localRoute(anchors,mode,signal),networkKind:'road'}
}
async function blackTicket(anchors,profile,detailed,signal){
 const road=()=>roadRoute(anchors,'bus',detailed,signal),velo=()=>roadRoute(anchors,'velo',detailed,signal),rail=async()=>({...await localRoute(anchors,'train',signal),networkKind:'rail'}),water=()=>waterRoute(anchors,{mode:'black',maxAccess:2500,signal});
 const profiles={road,velo,rail,water};
 if(profile!=='auto'&&profiles[profile]){const r=await profiles[profile]();return {...r,blackProfile:profile,source:'Black Ticket · '+r.source}}
 // Choose shortest real feasible network path including transfer access.
 // Automatic rail candidates need game points close to tracks; water needs
 // the same lake. The editor can override the selected network explicitly.
 const trials=await Promise.allSettled([road(),velo(),(async()=>{const r=await rail();if(r.snaps.some((p,i)=>dist(p,anchors[i])>250))throw Error('Nicht nahe an Bahn');return r})(),waterRoute(anchors,{mode:'black',maxAccess:450,signal})]);
 const routes=trials.filter(x=>x.status==='fulfilled').map(x=>x.value).filter(r=>r.geometry?.length>=2&&r.distance>0);
 if(!routes.length)throw Error('Keine Strassen-, Velo-, Bahn- oder Wasserroute gefunden. Prüfe die Lage der Spielfelder oder setze Wegmarken.');
 routes.sort((a,b)=>(a.distance+2*accessCost(a,anchors))-(b.distance+2*accessCost(b,anchors)));
 const r=routes[0],label={road:'Land',rail:'Bahn',water:'Wasser'}[r.networkKind];return {...r,blackProfile:'auto',source:'Black Ticket ('+label+') · '+r.source}
}
export async function calculateRoute(a,b,mode,via=[],{detailed=true,signal,blackProfile='auto'}={}){
 const anchors=[a,...via,b];
 if(mode==='ship')return shipRoute(anchors,signal);
 if(mode==='black')return blackTicket(anchors,blackProfile,detailed,signal);
 if(mode==='train')return {...await localRoute(anchors,'train',signal),networkKind:'rail'};
 return roadRoute(anchors,mode,detailed,signal);
}
