// Native one-page PDF 1.4. All geography, game lanes, labels and stations are native vector operations.
const enc=new TextEncoder(), mm=72/25.4, n=x=>Number(x.toFixed(5)).toString();
const rgb=s=>[1,3,5].map(i=>n(parseInt(s.slice(i,i+2),16)/255)).join(' ');
const win={0x2013:150,0x2014:151,0x2019:146,0x2018:145,0x201c:147,0x201d:148,0x20ac:128,0x2022:149};
const safe=s=>[...String(s)].map(c=>{const cp=c.codePointAt(0),v=win[cp]??(cp<256?cp:63);if(v===40||v===41||v===92)return '\\'+String.fromCharCode(v);return v<32||v>126?'\\'+v.toString(8).padStart(3,'0'):String.fromCharCode(v)}).join('');
// Helvetica's standard character advances (1000-em); especially exact digits for station centring.
const widthTable={ ' ':278,'i':222,'l':222,'I':278,'m':833,'w':722,'M':833,'W':944,'f':278,'t':278,'r':333,'j':222,'s':500,'a':556,'b':556,'c':500,'d':556,'e':556,'g':556,'h':556,'k':500,'n':556,'o':556,'p':556,'q':556,'u':556,'v':500,'x':500,'y':500,'z':500,'.':278,',':278,':':278,'/':278,'-':333,'·':278,'A':667,'B':667,'C':722,'D':722,'E':667,'F':611,'G':778,'H':722,'J':500,'K':667,'L':556,'N':722,'O':778,'P':667,'Q':778,'R':722,'S':667,'T':611,'U':722,'V':667,'X':667,'Y':667,'Z':611};
export function textWidth(s,size,bold){return [...String(s)].reduce((a,c)=>a+(/[0-9]/.test(c)?556:(widthTable[c]??widthTable[c.normalize('NFD')[0]]??556)+(bold&&/[a-z]/.test(c)?20:0)),0)*size/1000}
function sceneCommands(scene,board){
 const {layout:{w,h},items}=scene, pt=v=>n(v*mm), xy=p=>pt(p[0])+' '+pt(h-p[1]),cmds=[];
 const shape=(i,path)=>{
  const mode=i.fill&&i.stroke?'B':i.fill?'f':'S';
  return `q ${i.fill?rgb(i.fill)+' rg ':''}${i.stroke?rgb(i.stroke)+' RG '+pt(i.sw)+' w ':''}${path} ${mode} Q\n`
 };
 for(const i of items){
  if(i.type==='board'){const [dx,dy,dw,dh]=i.dest,[sx,sy,sw,sh]=i.src,k=dw/sw;if(Math.abs(dh/sh-k)>1e-5)throw Error('Kartenausschnitt darf nicht verzerrt werden.');cmds.push(`q ${pt(dx)} ${pt(h-dy-dh)} ${pt(dw)} ${pt(dh)} re W n ${n(k)} 0 0 ${n(k)} ${pt(dx-k*sx)} ${pt(h-dy-k*(board.layout.h-sy))} cm /Board Do Q\n`);continue}
  if(i.type==='image'){cmds.push(`q ${pt(i.w)} 0 0 ${pt(i.h)} ${pt(i.x)} ${pt(h-i.y-i.h)} cm /${i.key} Do Q\n`);continue}
  if(i.type==='polygon'){const p=i.rings.map(r=>r.map((v,j)=>xy(v)+(j?' l':' m')).join(' ')+' h').join(' ');cmds.push(`q ${rgb(i.fill)} rg ${p} f* Q\n`);continue}
  if(i.type==='roundrect'){const {x,y,w,h,r}=i,k=.5522847498*r;const P=(u,v)=>xy([u,v]);const p=[P(x+r,y)+' m',P(x+w-r,y)+' l',P(x+w-r+k,y)+' '+P(x+w,y+r-k)+' '+P(x+w,y+r)+' c',P(x+w,y+h-r)+' l',P(x+w,y+h-r+k)+' '+P(x+w-r+k,y+h)+' '+P(x+w-r,y+h)+' c',P(x+r,y+h)+' l',P(x+r-k,y+h)+' '+P(x,y+h-r+k)+' '+P(x,y+h-r)+' c',P(x,y+r)+' l',P(x,y+r-k)+' '+P(x+r-k,y)+' '+P(x+r,y)+' c h'].join(' ');cmds.push(shape(i,p));continue}
  if(i.type==='rect'){cmds.push(shape(i,`${pt(i.x)} ${pt(h-i.y-i.h)} ${pt(i.w)} ${pt(i.h)} re`));continue}
  if(i.type==='capsule'){
   const {x,y,r,half=0,angle=0}=i,a=angle*Math.PI/180,C=Math.cos(a),S=Math.sin(a),k=.5522847498*r;
   const P=(u,v)=>xy([x+C*u-S*v,y+S*u+C*v]);
   const p=[P(-half,-r)+' m',P(half,-r)+' l',P(half+k,-r)+' '+P(half+r,-k)+' '+P(half+r,0)+' c',P(half+r,k)+' '+P(half+k,r)+' '+P(half,r)+' c',P(-half,r)+' l',P(-half-k,r)+' '+P(-half-r,k)+' '+P(-half-r,0)+' c',P(-half-r,-k)+' '+P(-half-k,-r)+' '+P(-half,-r)+' c h'].join(' ');cmds.push(shape(i,p));continue;
  }
  if(i.type==='circle'){const x=i.x,y=i.y,r=i.r,k=.5522847498*r;
   const path=[xy([x+r,y])+' m',`${xy([x+r,y-k])} ${xy([x+k,y-r])} ${xy([x,y-r])} c`,`${xy([x-k,y-r])} ${xy([x-r,y-k])} ${xy([x-r,y])} c`,`${xy([x-r,y+k])} ${xy([x-k,y+r])} ${xy([x,y+r])} c`,`${xy([x+k,y+r])} ${xy([x+r,y+k])} ${xy([x+r,y])} c h`].join(' ');cmds.push(shape(i,path));continue
  }
  if(i.type==='line'){const p=i.commands?xy(i.start)+' m '+i.commands.map(c=>c.kind==='L'?xy(c.p)+' l':xy(c.c1)+' '+xy(c.c2)+' '+xy(c.p)+' c').join(' '):i.points.map((p,k)=>xy(p)+(k?' l':' m')).join(' ');
   cmds.push(`q ${rgb(i.stroke)} RG ${pt(i.sw)} w ${i.butt?0:1} J 1 j ${i.dash?'['+i.dash.map(pt).join(' ')+'] 0 d ':''}${p} S Q\n`);continue
  }
  if(i.type==='text'){const tw=textWidth(i.value,i.size,i.bold),x=i.x-(i.align==='center'?tw/2:i.align==='right'?tw:0);
   cmds.push(`BT /${i.bold?'F2':i.italic?'F3':'F1'} ${pt(i.size)} Tf ${rgb(i.fill)} rg 1 0 0 1 ${pt(x)} ${pt(h-i.y)} Tm (${safe(i.value)}) Tj ET\n`);
  }
 }

 return enc.encode('q 0 0 '+pt(w)+' '+pt(h)+' re W n\n'+cmds.join('')+'Q\n')
}
async function compressed(bytes){if(!globalThis.CompressionStream)return {bytes,filter:''};return {bytes:new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer()),filter:'/Filter /FlateDecode'}}
export async function renderDocument(pages,{board=null,images={}}={}){
 const pt=v=>n(v*mm),splits=[],offsets=[0];let length=0;
 const write=x=>{const b=typeof x==='string'?enc.encode(x):x instanceof Uint8Array?x:new Uint8Array(x);splits.push(b);length+=b.length};
 function obj(id,content){offsets[id]=length;write(id+' 0 obj\n');write(content);write('\nendobj\n')}
 function stream(id,dict,bytes){offsets[id]=length;write(id+' 0 obj\n<< '+dict+' /Length '+bytes.length+' >>\nstream\n');write(bytes);write('\nendstream\nendobj\n')}
 write('%PDF-1.4\n%GROSSFAHNDUNG-VECTOR\n');
 const fonts='/Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >>';let next=6,xobjects=[];
 if(board){const id=next++,c=await compressed(sceneCommands(board,null));stream(id,`/Type /XObject /Subtype /Form /FormType 1 /BBox [0 0 ${pt(board.layout.w)} ${pt(board.layout.h)}] /Resources << ${fonts} >> ${c.filter}`,c.bytes);xobjects.push('/Board '+id+' 0 R')}
 for(const [key,im] of Object.entries(images)){const id=next++;stream(id,`/Type /XObject /Subtype /Image /Width ${im.width} /Height ${im.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode`,im.bytes);xobjects.push('/'+key+' '+id+' 0 R')}
 const kids=[];
 for(const page of pages){const pid=next++,cid=next++;kids.push(pid+' 0 R');obj(pid,`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pt(page.layout.w)} ${pt(page.layout.h)}] /Resources << ${fonts} /XObject << ${xobjects.join(' ')} >> >> /Contents ${cid} 0 R >>`);const c=await compressed(sceneCommands(page,board));stream(cid,c.filter,c.bytes)}
 obj(1,'<< /Type /Catalog /Pages 2 0 R >>');obj(2,`<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${pages.length} >>`);
 obj(3,'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');obj(4,'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');obj(5,'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Oblique /Encoding /WinAnsiEncoding >>');
 const start=length;write('xref\n0 '+offsets.length+'\n0000000000 65535 f \n');for(let i=1;i<offsets.length;i++)write(String(offsets[i]).padStart(10,'0')+' 00000 n \n');write(`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`);return new Blob(splits,{type:'application/pdf'})
}
export async function renderPDF(scene){return renderDocument([scene])}
