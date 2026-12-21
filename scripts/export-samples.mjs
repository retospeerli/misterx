import fs from 'node:fs/promises';
import path from 'node:path';
import {buildGraph,validate} from '../graph.mjs';
import {makeScene,renderSVG} from '../render.mjs';
import {renderPDF} from '../pdf.mjs';
const [data,matrix,geo]=await Promise.all(['network-source','velo-matrix','geography'].map(async name=>JSON.parse(await fs.readFile(new URL('../data/'+name+'.json',import.meta.url),'utf8'))));
const out=process.argv[2]||'.';await fs.mkdir(out,{recursive:true});
for(const format of ['DIN_A0','DIN_A1','DIN_A2']){
 const graph=buildGraph(data,matrix,{format}),report=validate(graph,data,matrix);if(!report.ok)throw Error(report.errors.join('; '));
 const sc=makeScene(JSON.parse(JSON.stringify(graph)),{geography:geo});
 const stem=path.join(out,'SeeFahndung-Zuerichsee-'+format.replace('DIN_','')+'-v1.1.0');
 await fs.writeFile(stem+'.json',JSON.stringify(graph,null,2)+'\n');
 await fs.writeFile(stem+'.svg','<?xml version="1.0" encoding="UTF-8"?>\n'+renderSVG(sc));
 await fs.writeFile(stem+'.pdf',new Uint8Array(await (await renderPDF(sc)).arrayBuffer()));
 console.log(format,report.metrics,sc.routeStats,'labels',sc.labelReport.boxes.length);
}
