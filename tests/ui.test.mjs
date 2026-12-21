import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
// Minimal DOM smoke test for application startup and download event wiring.
// This is not a visual/browser integration test.
test('App initialisiert, Druckformat/Labels/Seetaxi und Export funktionieren im DOM-Smoke-Test',async()=>{
 const elements=new Map(),downloads=[];
 class El{
  constructor(id){this.id=id;this.style={};this.handlers={};this.children=[];this.dataset={};this.textContent='';this.value='';this.checked=true}
  addEventListener(type,fn){this.handlers[type]=fn}
  setAttribute(key,value){this[key]=value}
  querySelector(q){if(q==='svg')return this.svg??=new El('mock-svg');return null}
  replaceChildren(...v){this.children=v}
  append(...v){this.children.push(...v)}
  remove(){}
  click(){if(this.download)downloads.push(this.download);else return this.handlers.click?.({target:this})}
 }
 const get=id=>{if(!elements.has(id))elements.set(id,new El(id));return elements.get(id)};
 for(const [k,v]of Object.entries({density:'3',stationSearch:''}))get(k).value=v;
 const formats=['DIN_A2','DIN_A1','DIN_A0'].map(f=>{const b=new El(f);b.dataset.format=f;return b});
 globalThis.document={getElementById:get,querySelectorAll:()=>formats,createElement:()=>new El('created'),createElementNS:()=>new El('svg-created'),body:new El('body')};
 globalThis.fetch=async url=>{try{const bytes=await fs.readFile(new URL('../'+url,import.meta.url));return {ok:true,json:async()=>JSON.parse(bytes)}}catch(e){return {ok:false,status:404}}};
 const realTimeout=globalThis.setTimeout;globalThis.setTimeout=(fn,ms)=>ms===90000?0:realTimeout(fn,ms);
 try{
  await import('../app.mjs');
  assert.match(get('graphStatus').textContent,/Graph validiert/);
  assert.match(get('sizeLabel').textContent,/1189 × 841 mm/);assert.match(get('board').innerHTML,/fill-rule="evenodd"/);
  await formats[0].click();
  assert.match(get('sizeLabel').textContent,/594 × 420 mm/);assert.match(get('vectorStatus').textContent,/38 Orts/);
  get('labels').checked=false;get('labels').handlers.change();
  assert.doesNotMatch(get('board').innerHTML,/>PFANNENSTIEL</i);
  get('labels').checked=true;get('labels').handlers.change();assert.match(get('board').innerHTML,/>Pfannenstiel</);
  get('taxi').checked=false;get('taxi').handlers.change();
  assert.doesNotMatch(get('board').innerHTML,/stroke="#1A1A1A" stroke-width="0\.33/);
  await get('pdf').click();await get('svg').click();get('json').click();get('geographyDownload').click();
  assert.deepEqual(downloads,['SeeFahndung-Zuerichsee-A2-v1.1.0.pdf','SeeFahndung-Zuerichsee-A2-v1.1.0.svg','SeeFahndung-Zuerichsee-A2-v1.1.0.json','SeeFahndung-Geografie-v1.1.0.json']);
 }finally{globalThis.setTimeout=realTimeout}
});
