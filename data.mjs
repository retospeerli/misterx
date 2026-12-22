import {dist,intersect,geometryBounds,projection,ORDER,inside,lv95ToWgs,wgsToLv95} from './core.mjs?v=2.4.0';
import {detailedBuildings} from './buildings.mjs?v=2.4.0';
const cache=new Map();
export async function getJSON(name){if(!cache.has(name)){cache.set(name,(async()=>{const r=await fetch(new URL('./data/'+name+(name==='manifest.json'?'?v=2.4.0':''),import.meta.url));if(!r.ok)throw Error('Kartendaten fehlen: '+name+' ('+r.status+')');const b=await r.arrayBuffer();let txt;if(new Uint8Array(b)[0]===31&&new Uint8Array(b)[1]===139){if(!globalThis.DecompressionStream)throw Error('Browser unterstützt keine komprimierten Kartendaten. Bitte aktuellen Browser verwenden.');txt=await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).text()}else txt=new TextDecoder().decode(b);return JSON.parse(txt)})().catch(e=>{cache.delete(name);throw e}))}return cache.get(name)}
export async function tileKeys(b){const m=await getJSON('manifest.json'),[x,y]=m.origin,s=m.tileSize;return m.tiles.filter(k=>{const [i,j]=k.split('_').map(Number);return intersect(b,[x+i*s,y+j*s,x+(i+1)*s,y+(j+1)*s])})}
export async function loadTiles(b,cats){const keys=await tileKeys(b),data=await Promise.all(keys.map(k=>getJSON('tile_'+k+'.json.gz')));const out={};for(const cat of cats){const seen=new Set;out[cat]=[];for(const t of data)for(const f of t[cat]||[]){const id=cat==='label'?f.join(':'):f[0];if(seen.has(id))continue;seen.add(id);let box=cat==='label'?[f[2],f[3],f[2],f[3]]:geometryBounds(['forest','water','settlement'].includes(cat)?f[1][0]:f[2]);if(intersect(b,box))out[cat].push(f)}}return out}
export async function mapData(b,{overview=false,highResBuildings=false}={}){
 const manifest=await getJSON('manifest.json');
 if(overview){
  const [g,extra]=await Promise.all([getJSON('overview.json.gz'),manifest.buildingTiles?getJSON('overview-extra.json.gz'):Promise.resolve({})]);
  return {...g,...extra,buildingSource:'swissTLMRegio (generalisiert)'};
 }
 const keys=await tileKeys(b),buildingKeys=new Set(manifest.buildingTiles||[]);
 const [g,n,buildingGroups]=await Promise.all([loadTiles(b,['forest','settlement','water','road','river','boundary','label']),getJSON('network.json.gz'),Promise.all(keys.filter(k=>buildingKeys.has(k)).map(k=>getJSON('buildings_'+k+'.json.gz')))]);
 for(const k of ['rail','ship'])g[k]=n[k].filter(f=>intersect(b,geometryBounds(f[2])));
 const seen=new Set;g.building=[];for(const group of buildingGroups)for(const f of group)if(!seen.has(f[0])&&intersect(b,geometryBounds(f[1][0]))){seen.add(f[0]);g.building.push(f)}
 g.buildingSource='swissTLMRegio (generalisiert)';if(highResBuildings){try{const buildings=await detailedBuildings(b,manifest.detailedBuildingTiles||[]);if(buildings){g.building=buildings;g.buildingSource='swisstopo Vektorkacheln (Einzelgebäude)'}}catch(e){g.buildingWarning='Detaillierte Gebäude nicht vollständig erreichbar – generalisierte Gebäude verwendet.'}}return g
}
const stopMode=(k,m)=>k===m||(m==='black'&&k==='ship');
const harbourCache=new Map();
async function liveHarbours(p,radius){
 const r=Math.min(radius,850),key=p.map(x=>Math.round(x/500)).join(':');if(harbourCache.has(key))return harbourCache.get(key);
 const result=(async()=>{const sw=lv95ToWgs([p[0]-r,p[1]-r]),ne=lv95ToWgs([p[0]+r,p[1]+r]),box=[sw.lon,sw.lat,ne.lon,ne.lat].map(x=>x.toFixed(5)).join(',');
 const res=await fetch('https://api.openstreetmap.org/api/0.6/map?bbox='+box,{signal:AbortSignal.timeout?AbortSignal.timeout(9500):undefined});if(!res.ok)throw Error('Hafendaten nicht erreichbar');
 const doc=new DOMParser().parseFromString(await res.text(),'application/xml'),points=new Map,items=[];
 for(const n of doc.querySelectorAll('osm > node'))points.set(n.getAttribute('id'),wgsToLv95(+n.getAttribute('lat'),+n.getAttribute('lon')));
 for(const el of doc.querySelectorAll('osm > node, osm > way')){
 const tags=Object.fromEntries([...el.children].filter(x=>x.tagName==='tag').map(t=>[t.getAttribute('k'),t.getAttribute('v')]));
 if(!(tags.leisure==='marina'||tags.harbour==='yes'||tags.man_made==='pier'||tags.seamark_type==='harbour'||tags['seamark:type']==='harbour'))continue;
 let xy=points.get(el.getAttribute('id'));if(el.tagName==='way'){const pts=[...el.children].filter(x=>x.tagName==='nd').map(x=>points.get(x.getAttribute('ref'))).filter(Boolean);if(!pts.length)continue;xy=pts[Math.floor(pts.length/2)]}
 if(!xy)continue;items.push(['OSM-'+el.tagName+'-'+el.getAttribute('id'),tags.name||(tags.man_made==='pier'?'Bootssteg':'Bootshafen'),'black',...xy]);
 }return items})().catch(()=>[]);harbourCache.set(key,result);return result
}
export async function suggestStops(p,modes,radius,project){const data=await getJSON('stops.json.gz');const existing=project.nodes,primary=ORDER.find(m=>modes.includes(m)&&m!=='velo'&&m!=='black')||(modes.includes('black')?'black':'velo');let filtered=data.filter(s=>dist(p,[s[3],s[4]])<=radius&&stopMode(s[2],primary));if(primary==='velo')filtered=[];if(primary==='black')filtered=data.filter(s=>dist(p,[s[3],s[4]])<=radius);
 if(modes.includes('ship'))filtered=data.filter(s=>s[2]==='ship'&&dist(p,[s[3],s[4]])<=radius);
 else if(modes.includes('black')){const docks=await liveHarbours(p,radius);filtered.push(...docks.filter(s=>dist(p,[s[3],s[4]])<=radius));if(primary!=='black')filtered.push(...data.filter(s=>s[2]==='ship'&&dist(p,[s[3],s[4]])<=radius))}
 filtered.sort((a,b)=>{const order=k=>k==='black'?4:ORDER.indexOf(k);return (primary==='black'?0:order(a[2])-order(b[2]))||dist(p,[a[3],a[4]])-dist(p,[b[3],b[4]])});
 const result=[];for(const s of filtered){if(result.some(t=>dist(t.coord,[s[3],s[4]])<75))continue;
 const coord=[s[3],s[4]],nearby=data.filter(t=>dist(coord,[t[3],t[4]])<=350);
 const served=ORDER.filter(m=>m==='velo'||(m==='black'&&modes.includes('black'))||stopMode(s[2],m)||nearby.some(t=>stopMode(t[2],m)));const already=existing.find(n=>dist(n.coord,coord)<Math.max(80,project.frame.scale/1000*7.5));
 result.push({id:s[0],name:s[1],coord,mode:s[2],served,distance:dist(p,coord),existing:already?.id,source:s[0].startsWith('OSM')?'OSM':s[0].startsWith('TLM')?'swisstopo':'BAV'});
 if(result.length>=8)break
 }return result}
export async function suggestRoad(p,radius){const b=[p[0]-radius,p[1]-radius,p[0]+radius,p[1]+radius],r=await loadTiles(b,['road']);let best=null;for(const f of r.road){if([201,202,203,301,302,303].includes(f[1]))continue;const a=f[2];for(let i=2;i<a.length;i+=2){let q=projection(p,[a[i-2],a[i-1]],[a[i],a[i+1]]);if(!best||q.d<best.d)best=q}}return best&&best.d<=radius?{name:'Nächster Wegpunkt',coord:best.coord,mode:'velo',served:['velo'],distance:best.d,source:'swissTLMRegio'}:null}
export function wmsURL(b,w,h){return 'https://wms.geo.admin.ch/?'+new URLSearchParams({SERVICE:'WMS',REQUEST:'GetMap',VERSION:'1.3.0',LAYERS:'ch.swisstopo.pixelkarte-farbe-pk25.noscale',STYLES:'default',CRS:'EPSG:2056',BBOX:b.join(','),WIDTH:Math.min(2400,Math.max(1,Math.round(w))),HEIGHT:Math.min(2400,Math.max(1,Math.round(h))),FORMAT:'image/jpeg',TRANSPARENT:'false'})}
export async function searchPlaces(q){const u='https://api3.geo.admin.ch/rest/services/api/SearchServer?'+new URLSearchParams({searchText:q,type:'locations',sr:'2056',limit:8,lang:'de'});const r=await fetch(u);if(!r.ok)throw Error('Ortssuche nicht erreichbar');const j=await r.json();return (j.results||[]).map(x=>{const a=x.attrs||{};return {name:(a.label||a.detail||'Ort').replace(/<[^>]*>/g,'').replace(/&amp;/g,'&'),coord:[Number(a.y),Number(a.x)]}}).filter(a=>a.coord.every(Number.isFinite))}
// Live stop suggestion source from BAV is bundled; no automatic station creation.
