// Decode the official swisstopo base vector tile's building polygons only.
// Vector tiles are WebMercator; project to LV95 for physical-size printing.
import {wgsToLv95,lv95ToWgs,geometryBounds,intersect} from './core.mjs?v=2.3.0';
const Z=14,N=2**Z,cache=new Map;
const unwrap=async b=>b[0]===31&&b[1]===139?new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()):b;
class PBF{
 constructor(b){this.b=b;this.i=0}
 varint(){let v=0,m=1,k;do{if(this.i>=this.b.length)throw Error('Ungültige Vektorkachel');k=this.b[this.i++];v+=(k&127)*m;m*=128}while(k&128);return v}
 bytes(){const l=this.varint(),i=this.i;this.i+=l;if(this.i>this.b.length)throw Error('Ungültige Vektorkachel');return this.b.subarray(i,this.i)}
 skip(w){if(w===0)this.varint();else if(w===2)this.bytes();else if(w===1)this.i+=8;else if(w===5)this.i+=4;else throw Error('Unbekanntes PBF-Feld')}
 fields(fn){while(this.i<this.b.length){const tag=this.varint(),w=tag%8,k=Math.floor(tag/8);if(!fn(k,w))this.skip(w)}}
}
const decoder=new TextDecoder,zz=v=>v%2?-(v+1)/2:v/2,area=r=>r.reduce((s,p,i)=>{const q=r[(i+1)%r.length];return s+p[0]*q[1]-q[0]*p[1]},0)/2;
function clip(r,extent){let v=r;for(const [axis,limit,sign] of [[0,0,1],[0,extent,-1],[1,0,1],[1,extent,-1]]){const out=[];if(!v.length)return [];for(let i=0,j=v.length-1;i<v.length;j=i++){const a=v[j],b=v[i],A=(a[axis]-limit)*sign>=0,B=(b[axis]-limit)*sign>=0;if(A!==B){const t=(limit-a[axis])/(b[axis]-a[axis]);out.push([a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t])}if(B)out.push(b)}v=out}return v}
function projectPt(p,x,y,extent){const xx=(x+p[0]/extent)/N,yy=(y+p[1]/extent)/N,lon=xx*360-180,lat=Math.atan(Math.sinh(Math.PI*(1-2*yy)))*180/Math.PI;return wgsToLv95(lat,lon)}
function feature(bytes,x,y,extent,i){let type=0,geometry=null;
 const f=new PBF(bytes);f.fields((k,w)=>{if(k===3&&w===0){type=f.varint();return true}if(k===4&&w===2){geometry=f.bytes();return true}return false});if(type!==3||!geometry)return [];
 const g=new PBF(geometry);let X=0,Y=0,r=null,rings=[];
 while(g.i<g.b.length){const cmd=g.varint(),op=cmd%8,count=Math.floor(cmd/8);if(op===1||op===2){for(let j=0;j<count;j++){X+=zz(g.varint());Y+=zz(g.varint());if(op===1){if(r?.length>=3)rings.push(r);r=[]}r?.push([X,Y])}}else if(op===7){if(r?.length>=3)rings.push(r);r=null}else throw Error('Ungültiger Gebäudevektor')}
 if(r?.length>=3)rings.push(r);
 const out=[];let poly=null;for(const r of rings){const a=area(r);if(!a)continue;const clipped=clip(r,extent);if(a>0){poly=null;if(clipped.length>=3){poly=[];out.push(poly)}}if(!poly||clipped.length<3)continue;const flat=clipped.flatMap(p=>projectPt(p,x,y,extent));flat.push(flat[0],flat[1]);poly.push(flat)}
 return out.filter(p=>p.length).map((p,j)=>['VT'+x+'_'+y+'_'+i+'_'+j,p])
}
export async function decodeBuildings(raw,x,y){const tile=new PBF(await unwrap(raw)),out=[];tile.fields((k,w)=>{if(k!==3||w!==2)return false;const layer=new PBF(tile.bytes());let name='',extent=4096,features=[];layer.fields((a,v)=>{if(a===1&&v===2){name=decoder.decode(layer.bytes());return true}if(a===2&&v===2){features.push(layer.bytes());return true}if(a===5&&v===0){extent=layer.varint();return true}return false});if(name==='building')for(let i=0;i<features.length;i++)out.push(...feature(features[i],x,y,extent,i));return true});return out}
function tileOf(p){const {lat,lon}=lv95ToWgs(p);return [(lon+180)/360*N,(1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)/2*N]}
export function buildingKeys(b){const pts=[[b[0],b[1]],[b[0],b[3]],[b[2],b[1]],[b[2],b[3]]].map(tileOf),xs=pts.map(p=>p[0]),ys=pts.map(p=>p[1]),keys=[];for(let x=Math.floor(Math.min(...xs));x<=Math.floor(Math.max(...xs));x++)for(let y=Math.floor(Math.min(...ys));y<=Math.floor(Math.max(...ys));y++)keys.push([x,y]);return keys}
async function load(x,y,local){const k=x+'_'+y;if(!cache.has(k))cache.set(k,(async()=>{const url=local.has(k)?new URL('./data/vt-building-'+k+'.json.gz',import.meta.url):'https://vectortiles0.geo.admin.ch/tiles/ch.swisstopo.base.vt/v1.0.0/14/'+x+'/'+y+'.pbf',r=await fetch(url,{signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('Gebäudekachel '+k+' fehlt');const bytes=new Uint8Array(await r.arrayBuffer());return local.has(k)?JSON.parse(decoder.decode(await unwrap(bytes))):decodeBuildings(bytes,x,y)})().catch(e=>{cache.delete(k);throw e}));return cache.get(k)}
export async function detailedBuildings(b,localKeys=[],maxTiles=180){const keys=buildingKeys(b);if(keys.length>maxTiles)return null;const local=new Set(localKeys),out=[];let i=0;await Promise.all(Array.from({length:Math.min(10,keys.length)},async()=>{while(i<keys.length){const [x,y]=keys[i++],items=await load(x,y,local);for(const f of items)if(intersect(b,geometryBounds(f[1][0])))out.push(f)}}));return out}
