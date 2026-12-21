import fs from 'node:fs/promises';import {buildGraph,validate} from '../graph.mjs';
const read=async p=>JSON.parse(await fs.readFile(new URL(p,import.meta.url),'utf8'));
const data=await read('../data/network-source.json'),matrix=await read('../data/velo-matrix.json');
const format=process.argv[2]||'DIN_A0',density=Number(process.argv[3]||3);
const graph=buildGraph(data,matrix,{format,density}),report=validate(graph,data,matrix);
if(!report.ok){console.error(report);process.exit(1)}
const suffix=format.toLowerCase().replace('din_','');
await fs.writeFile(new URL('../data/graph-'+suffix+'.json',import.meta.url),JSON.stringify(graph,null,2)+'\n');
await fs.writeFile(new URL('../data/validation-'+suffix+'.json',import.meta.url),JSON.stringify(report,null,2)+'\n');
console.log(report);
