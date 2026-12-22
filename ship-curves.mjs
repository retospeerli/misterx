// Cartographic, water-aware approach curves. The game graph and raw network
// geometries stay unchanged. Coordinates here are physical print millimetres.
import {worldToPaper,dist,pathDistance} from './core.mjs?v=2.4.1';
const add=(a,b)=>[a[0]+b[0],a[1]+b[1]],sub=(a,b)=>[a[0]-b[0],a[1]-b[1]],mul=(a,k)=>[a[0]*k,a[1]*k],dot=(a,b)=>a[0]*b[0]+a[1]*b[1],norm=v=>{const d=Math.hypot(...v);return d>1e-8?mul(v,1/d):[0,0]},lerp=(a,b,t)=>add(a,mul(sub(b,a),t));
function inRing(p,r){let hit=false;for(let i=0,j=r.length-1;i<r.length;j=i++){const a=r[i],b=r[j];if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])hit=!hit}return hit}
export function prepareWater(features,frame){return (features||[]).map(f=>{const rings=f[1].map(flat=>Array.from({length:flat.length/2},(_,i)=>worldToPaper([flat[i*2],flat[i*2+1]],frame)));let b=[Infinity,Infinity,-Infinity,-Infinity];for(const p of rings[0]||[]){b[0]=Math.min(b[0],p[0]);b[1]=Math.min(b[1],p[1]);b[2]=Math.max(b[2],p[0]);b[3]=Math.max(b[3],p[1])}return {rings,b}}).filter(f=>f.rings[0]?.length>2)}
export function isWater(p,water){for(const f of water){const b=f.b;if(p[0]>=b[0]&&p[0]<=b[2]&&p[1]>=b[1]&&p[1]<=b[3]&&inRing(p,f.rings[0])&&!f.rings.slice(1).some(r=>inRing(p,r)))return true}return false}
function bezier(a,b,c,d){const len=dist(a,b)+dist(b,c)+dist(c,d),N=Math.max(4,Math.ceil(len/.45));return Array.from({length:N+1},(_,i)=>{const t=i/N,u=1-t;return [u*u*u*a[0]+3*u*u*t*b[0]+3*u*t*t*c[0]+t*t*t*d[0],u*u*u*a[1]+3*u*u*t*b[1]+3*u*t*t*c[1]+t*t*t*d[1]]})}
function trim(path,d){let remaining=d;for(let i=1;i<path.length;i++){const l=dist(path[i-1],path[i]);if(l<1e-8)continue;if(remaining<=l){const q=lerp(path[i-1],path[i],remaining/l);return {q,tangent:norm(sub(path[i],path[i-1])),rest:[q,...path.slice(i)]}}remaining-=l}const q=path.at(-1);return {q,tangent:norm(sub(q,path.at(-2))),rest:[q]}}
function safeCurve(curve,water){
 if(!water.length)return true;
 // Snap points from a generalized shipping axis may be on the exact boundary.
 // Permit an initial <=1.5 mm shoreline tolerance, thereafter require water.
 let travelled=0;for(let i=1;i<curve.length;i++){travelled+=dist(curve[i-1],curve[i]);if(travelled<=1.5)continue;if(!isWater(curve[i],water)||!isWater(lerp(curve[i-1],curve[i],.5),water))return false}return true
}
function accessCurve(center,s,u){
 const d=dist(center,s);if(d<.01)return [center,s];const v=norm(sub(s,center));
 // Solid blue station approach, with the same outgoing tangent as the lake curve.
 const turn=dot(v,u)>.05?u:v;return bezier(center,add(center,mul(v,d*.36)),sub(s,mul(turn,d*.30)),s)
}
function approach(center,path,length,water){
 const s=path[0],j=trim(path,length),t=j.q,heading=norm(sub(t,s)),out=norm(sub(s,center)),available=water.filter(f=>{const b=f.b,r=length+30;return b[0]<s[0]+r&&b[2]>s[0]-r&&b[1]<s[1]+r&&b[3]>s[1]-r});
 const d=dist(s,t),stem=Math.min(20,Math.max(2,d*.55));
 const dirs=[];if(Math.hypot(...out)>.1)dirs.push(out);dirs.push(heading);for(let i=0;i<24;i++)dirs.push([Math.cos(i*Math.PI/12),Math.sin(i*Math.PI/12)]);
 const scored=dirs.map(u=>{let score=dot(u,heading)*1.0+dot(u,out)*(dist(s,center)>.5?2.3:.15);if(available.length){
   for(const k of [.3,.65,1]){const q=add(s,mul(u,stem*k));score+=isWater(q,available)?2:-8;for(const a of [0,Math.PI/2,Math.PI,Math.PI*1.5])score+=isWater(add(q,[Math.cos(a)*2.2,Math.sin(a)*2.2]),available)?.35:-.5}
  }return {u,score}}).sort((a,b)=>b.score-a.score);
 let chosen=null;
 for(const scale of [1,.72,.45,.22]){for(const {u} of scored){
  const c=bezier(s,add(s,mul(u,stem*scale)),sub(t,mul(j.tangent,Math.min(d*.4,12)*scale)),t);
  if(safeCurve(c,available)){chosen={u,c};break}
 }if(chosen)break}
 if(!chosen){const u=norm(sub(path[1],s));return {pts:accessCurve(center,s,u),rest:path}}
 return {pts:[...accessCurve(center,s,chosen.u),...chosen.c.slice(1)],rest:j.rest}
}
// Bow a near-shore course toward navigable open water, not toward land.
// Preserve raw geometry for routing and explicit waypoint edits.
function offshoreBow(path,water){
 if(!water.length||path.length<2)return path;
 const L=pathDistance(path),v=sub(path.at(-1),path[0]),chord=Math.hypot(...v);
 if(L<22||chord<L*.78)return path;
 const u=norm(v),normal=[-u[1],u[0]],samples=[{p:path[0],s:0}];let travelled=0;
 for(let i=1;i<path.length;i++){const a=path[i-1],b=path[i],d=dist(a,b),N=Math.max(1,Math.ceil(d/1.8));for(let j=1;j<=N;j++)samples.push({p:lerp(a,b,j/N),s:(travelled+d*j/N)/L});travelled+=d}
 const probes=samples.filter((q,i)=>q.s>.13&&q.s<.87&&i%Math.max(1,Math.floor(samples.length/18))===0);
 if(!probes.length)return path;
 const openScore=pts=>pts.reduce((sum,p)=>sum+[[-1,0],[1,0],[0,-1],[0,1],[-.707,-.707],[.707,.707],[-.707,.707],[.707,-.707]].reduce((n,d)=>n+(isWater(add(p,mul(d,10)),water)?1:0),0),0)/pts.length;
 const baseScore=openScore(probes.map(q=>q.p));if(baseScore>=7.95)return path;
 let best=null,score=baseScore+.05;
 for(const k of [-1,1])for(const magnitude of [Math.min(26,L*.16),Math.min(15,L*.10),Math.min(8,L*.05)]){
  const offset=q=>add(q.p,mul(normal,k*magnitude*Math.sin(Math.PI*q.s)));
  const candidate=samples.map(offset);let safe=true;for(let i=1;i<candidate.length;i++){if(samples[i].s*L<1.5||(1-samples[i].s)*L<1.5)continue;if(!isWater(candidate[i],water)||!isWater(lerp(candidate[i-1],candidate[i],.5),water)){safe=false;break}}
  if(!safe)continue;const rating=openScore(probes.map(offset));if(rating>score){score=rating;best=candidate}
 }
 return best||path
}
export function shipPath(points,start,end,water=[],bow=true){
 // Both ends always reach the game point, even for old project files whose
 // actual ferry geometry starts some distance offshore.
 if(points.length<2)return points;
 if(bow)points=offshoreBow(points,water);
 const total=pathDistance(points);if(total<.01)return [start,...points,end];
 const length=Math.min(40,Math.max(4,total*.22),total*.42),left=approach(start,points,length,water);
 const reverse=[...left.rest].reverse(),right=approach(end,reverse,Math.min(length,pathDistance(reverse)*.55),water);
 let out=[...left.pts,...right.rest.slice().reverse().slice(1),...right.pts.slice().reverse().slice(1)];
 out=out.filter((p,i)=>i===0||dist(p,out[i-1])>.0001);if(dist(out[0],start)>.0001)out.unshift(start);else out[0]=start;if(dist(out.at(-1),end)>.0001)out.push(end);else out[out.length-1]=end;return out
}
