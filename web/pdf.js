// Offline A4 export. Only consume the typesetter's own SVG vocabulary. No
// editable DOM, external font files, source attachments or work history.
const scorePDF=(()=>{
 const n=v=>String(Math.round(v*10000)/10000),hex=v=>v.toString(16).padStart(2,'0');
 const wide=s=>String(s).split('').map(c=>c.charCodeAt(0).toString(16).padStart(4,'0')).join('');
 const utf8=new TextEncoder(),bytes=v=>typeof v==='string'?utf8.encode(v):v;
 const rgb=col=>[1,3,5].map(k=>n(parseInt(col.slice(k,k+2),16)/255)).join(' ');
 const ref=id=>id+' 0 R';
 class Document{
  objects=[null];
  add(data=null){return this.objects.push(data)-1}
  async stream(data,props=''){
   let raw=bytes(data),filter='';
   if(raw.length>256&&typeof CompressionStream==='function'){
    const compressed=new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate'));
    raw=new Uint8Array(await new Response(compressed).arrayBuffer());filter=' /Filter /FlateDecode'
   }
   return this.add(new Blob(['<< /Length ',String(raw.length),filter,' ',props,' >>\nstream\n',raw,'\nendstream']))
  }
  finish(root,info){
   const pieces=[],offsets=['0000000000 65535 f \n'];let pos=0;
   const append=v=>{const part=typeof v==='string'?bytes(v):v;pieces.push(part);pos+=part.size??part.length};
   append('%PDF-1.7\n%\u00e2\u00e3\u00cf\u00d3\n');
   for(let k=1;k<this.objects.length;k++){
    offsets.push(String(pos).padStart(10,'0')+' 00000 n \n');
    append(k+' 0 obj\n');append(this.objects[k]);append('\nendobj\n')
   }
   const start=pos,count=offsets.length;
   append('xref\n0 '+count+'\n'+offsets.join('')+'trailer\n<< /Size '+count+' /Root '+ref(root)+' /Info '+ref(info)+' >>\nstartxref\n'+start+'\n%%EOF\n');
   return new Blob(pieces,{type:'application/pdf'})
  }
 }
 // PDF standard fonts for the notes, numbers and Latin expressions.
 const faces=['Helvetica','Helvetica-Bold','Times-BoldItalic'];
 const widths=[
  [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584],
  [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584],
  [250,389,555,500,500,833,778,278,333,333,500,570,250,333,250,278,500,500,500,500,500,500,500,500,500,500,333,333,570,570,570,500,832,667,667,667,722,667,667,722,778,389,500,667,611,889,722,722,611,722,667,556,611,722,667,889,667,611,611,333,278,333,570,500,333,500,500,444,500,444,333,500,556,278,278,500,278,778,556,500,500,500,389,389,278,556,444,667,500,444,389,348,220,348,570],
 ];
 // Embed only the additional glyphs used by this part. Type 3 masks keep
 // Chinese names and music symbols visible offline; ToUnicode keeps them
 // searchable even when the recipient doesn't have the author's fonts.
 class Lettering{
  constructor(doc){
   this.doc=doc;this.fonts=faces.map(face=>doc.add('<< /Type /Font /Subtype /Type1 /BaseFont /'+face+' /Encoding /WinAnsiEncoding >>'));
   this.map=new Map();this.groups=[];
   const c=document.createElement('canvas');c.width=c.height=288;
   this.ctx=c.getContext('2d',{willReadFrequently:true})
  }
  glyph(ch,face){
   const cp=ch.codePointAt(0);
   if(cp>=32&&cp<=126)return {font:face,code:cp,w:widths[face][cp-32]};
   const key=face+ch;if(this.map.has(key))return this.map.get(key);
   let group=this.groups.at(-1);
   if(!group||group.length===240){group=[];this.groups.push(group);this.fonts.push(this.doc.add())}
   const ctx=this.ctx;
   ctx.font=(face?'bold ':'')+'192px '+(face===0?'"Songti SC",SimSun,serif':'Arial,"PingFang SC","Microsoft YaHei",sans-serif');
   const w=Math.round(ctx.measureText(ch).width*1000/192);
   const item={ch,font:this.fonts.length-1,code:group.length+1,w,face};
   this.map.set(key,item);group.push(item);return item
  }
  run(s,face){return Array.from(String(s).replace(/[\x00-\x1f\x7f]/g,' '),ch=>this.glyph(ch,face))}
  width(s,size,face=0){return this.run(s,face).reduce((a,c)=>a+c.w,0)*size/1000}
  text(s,x,y,size,face=0,align='start',color='#14292d',max=Infinity){
   if(!s)return '';
   const chars=this.run(s,face),w=chars.reduce((a,c)=>a+c.w,0)*size/1000;
   const scale=w>max?max/w:1;
   x-=w*scale*(align==='middle'?.5:align==='end'?1:0);
   let out='BT '+rgb(color)+' rg '+n(scale)+' 0 0 -1 '+n(x)+' '+n(y)+' Tm ',prev=-1;
   for(const c of chars){
    if(prev!==c.font){out+=(prev>=0?'> Tj ':'')+'/F'+c.font+' '+n(size)+' Tf <';prev=c.font}
    out+=hex(c.code)
   }
   return out+'> Tj ET\n'
  }
  mask(item){
   const ctx=this.ctx;
   ctx.clearRect(0,0,288,288);
   ctx.font=(item.face?'bold ':'')+'192px '+(item.face===0?'"Songti SC",SimSun,serif':'Arial,"PingFang SC","Microsoft YaHei",sans-serif');
   ctx.fillText(item.ch,48,216);
   const px=ctx.getImageData(0,0,288,288).data,lines=[];
   for(let y=0;y<288;y++){
    let line='';
    for(let x=0;x<288;x+=8){
     let byte=0;for(let i=0;i<8;i++)byte=(byte<<1)+(px[4*(y*288+x+i)+3]>=120?1:0);
     line+=hex(byte)
    }
    lines.push(line)
   }
   return item.w+' 0 -250 -375 1250 1125 d1\nq 1500 0 0 1500 -250 -375 cm\nBI /IM true /W 288 /H 288 /BPC 1 /D [1 0] /F /AHx ID\n'+lines.join('\n')+'>\nEI Q'
  }
  async finalize(){
   for(const group of this.groups){
    const procs=[],names=[],widths=[];let cmap='/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /JianpuUTF16 def\n/CMapType 2 def\n1 begincodespacerange\n<00> <FF>\nendcodespacerange\n';
    for(let i=0;i<group.length;i++){
     const item=group[i],name='/g'+item.code;
     procs.push(name+' '+ref(await this.doc.stream(this.mask(item))));names.push(name);widths.push(item.w);
     if(i%100===0)cmap+=Math.min(100,group.length-i)+' beginbfchar\n';
     cmap+='<'+hex(item.code)+'> <'+wide(item.ch)+'>\n';
     if(i%100===99||i===group.length-1)cmap+='endbfchar\n'
    }
    const unicode=await this.doc.stream(cmap+'endcmap\nCMapName currentdict /CMap defineresource pop\nend\nend');
    this.doc.objects[this.fonts[group[0].font]]='<< /Type /Font /Subtype /Type3 /FontBBox [-250 -375 1250 1125] /FontMatrix [.001 0 0 .001 0 0] /CharProcs << '+procs.join(' ')+' >> /Resources << >> /Encoding << /Type /Encoding /Differences [1 '+names.join(' ')+'] >> /FirstChar 1 /LastChar '+group.length+' /Widths ['+widths.join(' ')+'] /ToUnicode '+ref(unicode)+' >>'
   }
   return '<< '+this.fonts.map((id,k)=>'/F'+k+' '+ref(id)).join(' ')+' >>'
  }
 }
 // The score renderer uses absolute and relative moves, lines, cubic and
 // quadratic curves. Convert quadratic control points exactly to PDF cubics.
 function paths(data){
  const t=data.match(/[a-z]|[-+]?(?:\d*\.)?\d+(?:e[-+]?\d+)?/gi)||[];
  let x=0,y=0,a=0,b=0,out='',i=0;
  const pt=(u,v)=>n(u)+' '+n(v)+' ';
  while(i<t.length){
   const cmd=t[i++],c=cmd.toUpperCase(),rel=c!==cmd;
   const X=()=>+t[i++]+(rel?x:0),Y=()=>+t[i++]+(rel?y:0);
   if(c==='Z'){out+='h ';x=a;y=b;continue}
   let u=c==='V'?x:X(),v=c==='H'?y:Y();
   if(c==='M'){a=u;b=v;out+=pt(u,v)+'m '}
   else if('LHV'.includes(c))out+=pt(u,v)+'l ';
   else if(c==='C'){
    out+=pt(u,v)+pt(X(),Y());u=X();v=Y();out+=pt(u,v)+'c '
   }else if(c==='Q'){
    const endX=X(),endY=Y();
    out+=pt((x+2*u)/3,(y+2*v)/3)+pt((endX+2*u)/3,(endY+2*v)/3)+pt(endX,endY)+'c ';
    u=endX;v=endY
   }else throw Error('谱面出现无法导出的曲线');
   x=u;y=v
  }
  return out
 }
 function rounded(x,y,w,h,rx,ry){
  if(!rx||!ry)return [x,y,w,h].map(n).join(' ')+' re ';
  const l=x+rx,r=x+w-rx,t=y+ry,b=y+h-ry,k=.55228475,ax=rx*k,ay=ry*k;
  const p=(...args)=>args.map(n).join(' ')+' ';
  return p(l,y)+'m '+p(r,y)+'l '+p(r+ax,y,x+w,t-ay,x+w,t)+'c '+p(x+w,b)+'l '+p(x+w,b+ay,r+ax,y+h,r,y+h)+'c '+p(l,y+h)+'l '+p(l-ax,y+h,x,b+ay,x,b)+'c '+p(x,t)+'l '+p(x,t-ay,l-ax,y,l,y)+'c h '
 }
 function drawRow(row,fonts){
  const svg=new DOMParser().parseFromString(row.svg,'image/svg+xml').documentElement;
  function paint(el){
   const name=el.localName,attr=k=>el.getAttribute(k),v=k=>Number(attr(k)||0);
   if(el.classList.contains('emptyInput')||el.classList.contains('hitbox'))return '';
   let out='',m=el.transform?.baseVal?.consolidate()?.matrix;
   if(m)out+='q '+[m.a,m.b,m.c,m.d,m.e,m.f].map(n).join(' ')+' cm\n';
   if(name==='g'||name==='svg')for(let node of el.children)out+=paint(node);
   else if(name==='text')out+=fonts.text(el.textContent,v('x'),v('y'),v('font-size'),attr('font-style')==='italic'?2:1,attr('text-anchor'),attr('fill'));
   else{
    const fill=attr('fill')?.startsWith('#'),stroke=attr('stroke')?.startsWith('#');
    if(!fill&&!stroke)return '';
    if(fill)out+=rgb(attr('fill'))+' rg ';
    if(stroke)out+=rgb(attr('stroke'))+' RG '+n(v('stroke-width')||1)+' w ';
    if(name==='path')out+=paths(attr('d'));
    else if(name==='rect')out+=rounded(v('x'),v('y'),v('width'),v('height'),v('rx'),v('ry')||v('rx'));
    else if(name==='circle'||name==='ellipse'){
     const rx=v('rx')||v('r'),ry=v('ry')||v('r');
     out+=rounded(v('cx')-rx,v('cy')-ry,rx*2,ry*2,rx,ry)
    }else throw Error('无法导出此谱面元素');
    out+=(stroke?fill?'B':'S':'f')+'\n'
   }
   if(m)out+='Q\n';return out
  }
  check(svg.localName==='svg','简谱排版失败，请重新打开曲目。');
  const data=paint(svg);check(!/NaN|Infinity/.test(data),'谱行坐标不完整');return data
 }
 async function imageObject(doc,canvas){
  const w=canvas.width,h=canvas.height,rgba=canvas.getContext('2d').getImageData(0,0,w,h).data;
  let grey=true;
  for(let i=0;i<rgba.length;i+=4)if(rgba[i]!==rgba[i+1]||rgba[i]!==rgba[i+2]){grey=false;break}
  const colors=grey?1:3,pixels=new Uint8Array(w*h*colors);
  for(let i=0,j=0;i<rgba.length;i+=4){
   pixels[j++]=rgba[i];if(!grey){pixels[j++]=rgba[i+1];pixels[j++]=rgba[i+2]}
  }
  return doc.stream(pixels,'/Type /XObject /Subtype /Image /Width '+w+' /Height '+h+' /ColorSpace /Device'+(grey?'Gray':'RGB')+' /BitsPerComponent 8')
 }
 const scale=184*72/25.4/900,margin=13*72/25.4,top=284*72/25.4;
 function pageHeader(f,score){
  const {title,part,credit=''}=score;
  const authors=[];
  for(const creditLine of credit.split(/\r?\n|　/)){
   let line='',w=0;
   for(const ch of creditLine.trim()){
    const advance=f.width(ch,19);
    if(line&&w+advance>247){authors.push(line);line='';w=0}
    w+=advance;line+=ch
   }
   if(line)authors.push(line)
  }
  const titleLimit=authors.length?397:875;
  const h=Math.max(74,authors.length*26+6),cy=h/2;
  const fit=Math.min(1,340/h);
  let text=f.text(title,450,cy-4,32.8,1,'middle','#101b1c',titleLimit)+f.text(part,450,cy+28,19,1,'middle','#101b1c',titleLimit);
  authors.forEach((s,i)=>text+=f.text(s,900,cy+7+(i-(authors.length-1)/2)*26,19,0,'end','#101b1c',247));
  const line=fit*h+10;
  return {height:line+14,svg:'q 1 0 0 '+n(fit)+' 0 0 cm\n'+text+'Q\n'+rule(line)}
 }
 const rule=y=>'.51 .6 .57 RG 1 w 0 '+n(y)+' m 900 '+n(y)+' l S\n';
 async function create(score,flagCount,printRows,crops,progress,numbers=score){
  const doc=new Document(),pages=doc.add(),fonts=new Lettering(doc),fontRef=doc.add();
  const header=pageHeader(fonts,score);
  const limit=Math.min(crops?1070:1120,Math.floor((top-margin)/scale-header.height-63));
  const chunks=pageGroups(printRows,crops,limit),kids=[];
  const status=crops&&numbers&&numbers!==score?'对照谱 · 上行五线谱改稿 / 下行导入简谱'+(flagCount?' · '+flagCount+' 处疑问':''):flagCount?'校对样张 · '+flagCount+' 处疑问':'排练分谱';
  for(let i=0;i<chunks.length;i++){
   progress('正在生成 PDF　'+(i+1)+' / '+chunks.length+' 页');
   await new Promise(resolve=>setTimeout(resolve,0));
   const images=[];
   let ops='q '+[scale,0,0,-scale,margin,top].map(v=>v.toFixed(7)).join(' ')+' cm\n'+header.svg;
   let y=header.height;
   for(const row of chunks[i]){
    const src=crops?.get(cropKey(row)),canvas=src?.render?await src.render():src,imageH=canvas?900*canvas.height/canvas.width:0;
    const size=imageH+row.height+(canvas?9:0),shrink=Math.min(1,limit/size);
    ops+='q '+n(shrink)+' 0 0 '+n(shrink)+' '+n((1-shrink)*450)+' '+n(y)+' cm\n';
    if(canvas){
     const name='/Staff'+images.length;
     images.push(name+' '+ref(await imageObject(doc,canvas)));
     ops+='q 900 0 0 '+n(-imageH)+' 0 '+n(imageH)+' cm '+name+' Do Q\n1 0 0 1 0 '+n(imageH)+' cm\n'
    }
    if(src?.render)canvas.width=1;
    ops+=drawRow(row,fonts)+'Q\n';y+=size*shrink
   }
   ops+=rule(y+18)+fonts.text(score.title+'　·　'+status,0,y+44,15,0,'start','#101b1c',765)+fonts.text((i+1)+' / '+chunks.length,900,y+44,15,0,'end','#101b1c')+'Q\n';
   const content=await doc.stream(ops);
   kids.push(ref(doc.add('<< /Type /Page /Parent '+ref(pages)+' /MediaBox [0 0 595.2756 841.8898] /Resources << /Font '+ref(fontRef)+' /XObject << '+images.join(' ')+' >> >> /Contents '+ref(content)+' >>')))
  }
  doc.objects[fontRef]=await fonts.finalize();
  doc.objects[pages]='<< /Type /Pages /Kids ['+kids.join(' ')+'] /Count '+kids.length+' >>';
  // Reimport must reproduce the numbered part actually shown. A staff-only
  // PDF carries no numbered data. Never embed sources, comments or history.
  const data=numbers?' /Jianpu3 ('+pack(normalize(numbers))+')':'';
  const root=doc.add('<< /Type /Catalog /Pages '+ref(pages)+data+' >>');
  const info=doc.add('<< /Title <FEFF'+wide(score.title+' · '+score.part)+'>'+(score.credit?' /Author <FEFF'+wide(score.credit)+'>':'')+' /Creator <FEFF'+wide('简谱工坊')+'> >>');
  return doc.finish(root,info)
 }
 return {create}
})();
