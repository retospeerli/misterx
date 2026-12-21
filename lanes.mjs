// Shared-corridor engraving in *print millimetres*, independent of endpoints.
// All source coordinates remain unchanged in the project.
import {worldToPaper,dist,projection,OUTER} from './core.mjs?v=2.1.0';
const STEP=1.35, SPACING=3.15, FADE=3.2;
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1], sub=(a,b)=>[a[0]-b[0],a[1]-b[1]], add=(a,b)=>[a[0]+b[0],a[1]+b[1]], mul=(a,k)=>[a[0]*k,a[1]*k], norm=v=>{const d=Math.hypot(...v);return d?mul(v,1/d):[0,0]}, lerp=(a,b,t)=>add(a,mul(sub(b,a),t));
const modeGroup=e=>e.mode==='train'?'rail':e.mode==='ship'?'water':e.mode==='black'?(e.networkKind||'water'):'road';
const modeOrder={rail:['train','black'],water:['ship','black'],road:['bus','velo','black']};
function densify(p){let out=[p[0]];for(let i=1;i<p.length;i++){const d=dist(p[i-1],p[i]);if(d<.0001)continue;const n=Math.ceil(d/STEP);for(let j=1;j<=n;j++)out.push(lerp(p[i-1],p[i],j/n))}return out}
class Parity {
 constructor(n){this.p=Int32Array.from({length:n},(_,i)=>i);this.s=new Int8Array(n).fill(1);this.rank=new Uint8Array(n)}
 root(i){const p=this.p[i];if(p===i)return i;const r=this.root(p);this.s[i]*=this.s[p];this.p[i]=r;return r}
 link(i,j,sign){let a=this.root(i),b=this.root(j);if(a===b)return;const v=this.s[i]*this.s[j]*sign;if(this.rank[a]<this.rank[b]){this.p[a]=b;this.s[a]=v}else{this.p[b]=a;this.s[b]=v;if(this.rank[a]===this.rank[b])this.rank[a]++}}
}
function key(x,y){return x+','+y}
function segmentIndex(segs,cell){const grid=new Map;for(const s of segs){const x=Math.floor(s.mid[0]/cell),y=Math.floor(s.mid[1]/cell),k=key(x,y);if(!grid.has(k))grid.set(k,[]);grid.get(k).push(s)}return grid}
function candidates(grid,s,cell){const x=Math.floor(s.mid[0]/cell),y=Math.floor(s.mid[1]/cell),a=[];for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++)for(const t of grid.get(key(x+dx,y+dy))||[])a.push(t);return a}
function circularDetour(path,c,r){
 // Insert exact entry/exit points and the smaller arc around a non-stop circle.
 // The centreline and transfer graph remain untouched.
 if(path.length<2)return path;
 const split=[path[0]];
 for(let i=1;i<path.length;i++){
  const a=path[i-1],b=path[i],v=sub(b,a),w=sub(a,c),A=dot(v,v),B=2*dot(w,v),C=dot(w,w)-r*r,D=B*B-4*A*C;
  if(A>1e-12&&D>0){const u=Math.sqrt(D);for(const t of [(-B-u)/(2*A),(-B+u)/(2*A)])if(t>1e-8&&t<1-1e-8)split.push(lerp(a,b,t))}
  split.push(b)
 }
 const inside=(a,b)=>dist(lerp(a,b,.5),c)<r-1e-6;
 const out=[split[0]];let i=0;
 while(i<split.length-1){
  if(!inside(split[i],split[i+1])){out.push(split[++i]);continue}
  const start=i;while(i<split.length-1&&inside(split[i],split[i+1]))i++;
  const a=split[start],b=split[i];if(dist(a,c)<r-.001||dist(b,c)<r-.001){for(let j=start+1;j<=i;j++)out.push(split[j]);continue}
  const u=Math.atan2(a[1]-c[1],a[0]-c[0]),v=Math.atan2(b[1]-c[1],b[0]-c[0]);let d=Math.atan2(Math.sin(v-u),Math.cos(v-u));
  // Slightly oversize the clearance to keep even the arc chords outside the circle.
  const count=Math.max(2,Math.ceil(Math.abs(d)/.11));for(let j=1;j<count;j++){const z=u+d*j/count;out.push([c[0]+r*Math.cos(z),c[1]+r*Math.sin(z)])}out.push(b);
 }
 return out
}
export function bypassNonStops(points,item,nodes){
 if(item.group!=='road')return points; // rail is never displaced; ships stay in water.
 const r= item.edge.mode==='bus'?10.4:item.edge.mode==='black'?13.55:8.95;
 let p=points;for(const node of nodes){if(node.id===item.edge.a||node.id===item.edge.b)continue;const c=node.paper;let close=false;for(let j=1;j<p.length;j++){if(Math.abs(p[j][0]-c[0])>r+dist(p[j-1],p[j])||Math.abs(p[j][1]-c[1])>r+dist(p[j-1],p[j]))continue;if(projection(c,p[j-1],p[j]).d<r-.02){close=true;break}}
  if(close)p=circularDetour(p,c,r);
 }return p
}
const layoutCache=new WeakMap();
export function layoutNetwork(project){
 const f=project.frame,edgeList=project.edges.filter(e=>e.status==='ok'&&e.geometry?.length>=2),nodes=project.nodes.map(n=>({id:n.id,paper:worldToPaper(n.coord,f)})),nodeMap=new Map(nodes.map(n=>[n.id,n]));
 const signature=[f.width,f.height,f.scale,...f.center,...nodes.flatMap(n=>[n.id,...n.paper]),...edgeList.flatMap(e=>[e.id,e.a,e.b,e.mode,e.networkKind,e.geometry])];
 const old=layoutCache.get(project);if(old&&old.signature.length===signature.length&&signature.every((x,i)=>x===old.signature[i]))return old.result;
 const items=[],segs=[];
 for(const edge of [...edgeList].sort((a,b)=>a.id.localeCompare(b.id))){
  const a=nodeMap.get(edge.a),b=nodeMap.get(edge.b);if(!a||!b)continue;
  const raw=edge.geometry.map(p=>worldToPaper(p,f)),p=densify(raw),group=modeGroup(edge),item={edge,raw,p,a,b,group,segments:[]};
  if(p.length<2)continue;let along=0;
  for(let i=1;i<p.length;i++){const u=norm(sub(p[i],p[i-1])),len=dist(p[i],p[i-1]),seg={id:segs.length,item,a:p[i-1],b:p[i],mid:lerp(p[i-1],p[i],.5),u,len,along:along+len/2,matches:new Map};along+=len;item.segments.push(seg);segs.push(seg)}
  items.push(item)
 }
 // Match nearby parallel pieces, irrespective of station IDs, and reject mere crossings.
 // 24m limit plus physical tolerance enables OSM/TLM geometries and differently sampled curves.
 const tol=Math.max(.035,Math.min(2.15,24000/f.scale)),cell=tol+STEP+0.2,grid=segmentIndex(segs,cell),dsu=new Parity(segs.length);
 for(const s of segs){
  for(const t of candidates(grid,s,cell)){
   if(s.item===t.item||s.item.group!==t.item.group)continue;
   const similarity=dot(s.u,t.u);if(Math.abs(similarity)<.92)continue;
   const q=projection(s.mid,t.a,t.b),v=sub(q.coord,s.mid),lateral=Math.abs(v[0]*s.u[1]-v[1]*s.u[0]),long=Math.abs(dot(v,s.u));
   if(lateral>tol||long>STEP*.68||q.d>tol+.25)continue;
   // A match must overlap longitudinally, not just meet at the two endpoints.
   const ends=[dot(sub(t.a,s.mid),s.u),dot(sub(t.b,s.mid),s.u)].sort((a,b)=>a-b);
   if(Math.min(s.len/2,ends[1])-Math.max(-s.len/2,ends[0])<Math.min(.16,s.len*.2,t.len*.2))continue;
   const k=t.item.edge.mode,score=q.d+long*.5+(1-Math.abs(similarity))*.7,prev=s.matches.get(k);
   if(!prev||score<prev.score)s.matches.set(k,{t,q,score,sign:similarity<0?-1:1});
  }
 }
 // Establish consistent lane orientation across shared stretches first, then
 // continuity along individual routes. Opposite travel directions use same lanes.
 for(const s of segs)for(const {t,sign} of s.matches.values())dsu.link(s.id,t.id,sign);
 for(const item of items)for(let i=1;i<item.segments.length;i++){const a=item.segments[i-1],b=item.segments[i];if(dot(a.u,b.u)>-.5)dsu.link(a.id,b.id,1)}
 const direction=new Map;
 for(const s of segs){const root=dsu.root(s.id);if(!direction.has(root))direction.set(root,(Math.abs(s.u[0])>.0001?Math.sign(s.u[0]):Math.sign(s.u[1]))*dsu.s[s.id]);s.sign=dsu.s[s.id]*direction.get(root)}
 // Build one locally ordered cross-section per shared piece. Rail is an immutable
 // anchor; road/water modes are distributed around a common reference centreline.
 for(const item of items){const mode=item.edge.mode,order=modeOrder[item.group]||[mode],S=item.segments;
  for(const s of S){
   const present=order.filter(m=>m===mode||s.matches.has(m));if(present.length<2||mode==='train')continue;
   const ref=present[0],normal=mul([-s.u[1],s.u[0]],s.sign),aligned=ref===mode?s.mid:s.matches.get(ref)?.q.coord||s.mid;
   const slot=item.group==='rail'?present.indexOf(mode)*SPACING:(present.indexOf(mode)-(present.length-1)/2)*SPACING;
   s.shift=mul(normal,slot+dot(sub(aligned,s.mid),normal));s.shared=true;
  }
  // Isolated almost-parallel touches are junctions, not shared streets.
  for(let i=0;i<S.length;){if(!S[i].shared){i++;continue}let j=i,total=0;while(j<S.length&&S[j].shared){total+=S[j].len;j++}if(total<1.75){for(let k=i;k<j;k++){S[k].shift=null;S[k].shared=false}}i=j}
  // Extend a short, smooth transition to the branch outside the shared stretch.
  const active=S.map(s=>s.shift);let before=-1;const left=S.map((s,i)=>{if(active[i])before=i;return before});let after=-1;const right=Array(S.length);for(let i=S.length-1;i>=0;i--){if(active[i])after=i;right[i]=after}
  const shifted=S.map((s,i)=>{if(active[i])return active[i];const j=left[i],k=right[i],dl=j<0?Infinity:s.along-S[j].along,dr=k<0?Infinity:S[k].along-s.along,best=dl<=dr?j:k,d=Math.min(dl,dr);return best>=0&&d<FADE?mul(active[best],.5+.5*Math.cos(Math.PI*d/FADE)):[0,0]});
  // Smooth only at corners and transitions, avoiding jagged lane changes.
  const smoothed=shifted.map((v,i)=>{let a=mul(v,2),w=2;for(const j of [i-1,i+1])if(j>=0&&j<S.length&&Math.abs(S[j].along-S[i].along)<1.9){a=add(a,shifted[j]);w++}return mul(a,1/w)});
  let points;
  if(mode==='train')points=item.raw; // precise original swisstopo vertices, no offset, no invented connector
  else if(!active.some(Boolean)&&item.group!=='road')points=item.raw;
  else points=item.p.map((p,i)=>{const a=smoothed[Math.max(0,i-1)],b=smoothed[Math.min(i,smoothed.length-1)];return add(p,mul(add(a,b),.5))});
  points=bypassNonStops(points,item,nodes);item.points=points;
 }
 const result=items.map(it=>({edge:it.edge,points:it.points,access:it.edge.mode==='train'?[]:[[it.a.paper,it.points[0]],[it.points.at(-1),it.b.paper]]}));
 layoutCache.set(project,{signature,result});return result
}
