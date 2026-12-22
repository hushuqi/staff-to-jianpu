// Written pitches are the canonical data. Playback alone uses transpose.
const staffKeys='Cb Gb Db Ab Eb Bb F C G D A E B F# C#'.split(' ');
function asABC(s,systems){
 const st=effective(s),tempo=q=>{
  let a=dur(q.beat)*256,b=1024;
  while(!(a%2)&&!(b%2)){a/=2;b/=2}
  return a+'/'+b+'='+Math.round(q.bpm)
 };
 const label=(u,pos='^')=>u==null||u===''?'':'"'+pos+String(u).replace(/["\r\n\\%!\[\]<>&{}$]/gu,' ')+'"';
 const ends=new Set(systems.map(r=>r.end)),close=new Map(),indices=[];
 const at=(map,k,t)=>map.set(k,(map.get(k)||'')+t);
 let k=0;
 const out=['X:1','%%measurenb 1','%%setbarnb '+s.bars[0].id,'M:'+st[0].meter,'L:1/64','Q:'+tempo(st[0]),'K:'+staffKeys[7+st[0].signature]+' clef=treble'];
 let line='';
 for(let b=0;b<s.bars.length;b++){
  const m=s.bars[b],q=st[b],prev=st[b-1],next=s.bars[b+1],acc=new Map();
  const [num,den]=q.meter.split('/').map(Number),beat=4/den*(num>3&&num%3===0&&den>=8?3:1);
  if(b===0&&m.repeat_start)line+='|:';
  if(m.ending&&/^\d+(?:[,\-]\d+)*\.?$/.test(m.ending))line+='['+String(m.ending).replace(/\.$/,'');
  if(b){
   if(prev.signature!==q.signature)line+='[K:'+staffKeys[7+q.signature]+']';
   if(prev.meter!==q.meter)line+='[M:'+q.meter+']';
   if(tempo(prev)!==tempo(q))line+='[Q:'+tempo(q)+']'
  }
  if(m.mark!=null&&String(m.mark))line+='[P:'+String(m.mark).replace(/[^\p{L}\p{N} ._-]/gu,'')+']';
  line+=label(m.text);
  const pitch=n=>{
    if(n.p==='R')return 'z';
    const [,letter,alt,oct]=n.p.match(/^([A-G])([b#]*)(-?\d+)$/);
    const sharp=q.signature>0,base=(sharp?'FCGDAEB':'BEADGCF').slice(0,Math.abs(q.signature)).includes(letter)?(sharp?'#':'b'):'';
    const id=letter+oct,show=n.acc||alt!==(acc.get(id)??base);
    acc.set(id,alt);
    return (show?({bb:'__',b:'_','':'=','#':'^','##':'^^'})[alt]:'')+
     (+oct>=5?letter.toLowerCase()+"'".repeat(+oct-5):letter+','.repeat(4-oct))
  };
  let t=0,left=0,ratio=1,grace='';
  if(m.rest||!m.notes.length){
   line+=(m.rest?'z':'x')+64*num/den;
   indices.push([b,0]);k++
  }
  for(const [i,n] of (m.notes||[]).entries()){
   const p=pitch(n);
   if(n.d==='g'&&m.notes[i+1]){grace+=p;k++;continue}
   indices.push([b,i]);
   if(i&&Math.abs(t/beat-Math.round(t/beat))<1e-6&&!left)line+=' ';
   if(n.tuplet){
    const [a,c]=n.tuplet;ratio=c/a;left=a;
    check(a<=9&&c<=9,'第 '+m.id+' 小节含两位数的连音比，请用 MusicXML 导出以保留准确时值。');
    line+='('+a+':'+c+':'+a
   }
   if(n.slur){line+='(';at(close,k+n.slur-1,')')}
   line+=label(n.text);
   if(n.dyn)line+=n.dyn==='sf'?label('sf','_'):'!'+n.dyn+'!';
   if(n.tr||n.trillSpan)line+='!trill!';
   if(n.accent)line+='!accent!';
   if(n.tenuto)line+='!tenuto!';
   if(n.staccato)line+='.';
   if(grace){line+='{'+grace+'}';grace=''}
   const d=dur(n.d),length=n.d==='g'?8:d*16;
   let a=length,z=1;while(!Number.isInteger(a)){a*=2;z*=2}
   line+=p+a+(z===1?'':'/'+z)+(n.tie?'-':'')+(close.get(k)||'');
   t+=d*(left?ratio:1);if(left)left--;k++
  }
  line+=m.repeat_end?(next?.repeat_start?'::':':|'):next?.repeat_start?'|:':!next?'|]':next.double?'||':'|';
  if(ends.has(b)){out.push(line);line=''}else line+=' '
 }
 return {abc:out.join('\n')+'\n',indices}
}
// A one-note hairpin has zero width in ABC. Use the actual space up to
// the following onset or barline, including continuations on later systems.
function writtenSpans(s,nodes,indices,svgs){
 const lines=svgs.map(svg=>svg.querySelector(':scope > g'));
 const selected=nodes.map((el,k)=>{
   const [b,i]=indices[k],v=svgs.indexOf(el.closest('svg')),head=(el.querySelector('.abcjs-notehead')||el).getBBox();
   return {el,v,b,i,x:head.x,n:s.bars[b].notes?.[i]}
 });
 function path(v,d,weight){
  const el=document.createElementNS('http://www.w3.org/2000/svg','path');
  for(const [key,value] of Object.entries({d,stroke:'currentColor','stroke-width':weight,fill:'none','stroke-linejoin':'round','pointer-events':'none'}))el.setAttribute(key,value);
  lines[v].appendChild(el)
 }
 const frames=lines.map(group=>{
  const box=group.getBBox();
  return {box,stave:group.querySelector('.abcjs-staff').getBBox(),bars:all('.abcjs-bar',group).map(e=>e.getBBox().x)}
 });
 const firstNotes=new Map();
 for(const node of selected)if(!firstNotes.has(node.v))firstNotes.set(node.v,node.x);
 for(const [k,p] of selected.entries()){
  if(!p.n)continue;
  for(const kind of ['trill','wedge']){
   const tr=kind==='trill',n=p.n,count=tr?n.trillSpan:n.wedge?(n.wedgeSpan||1):0;
   if(!count)continue;
   const last=Math.min(k+count-1,selected.length-1),end=selected[last],next=selected[last+1];
   const glyph=p.el.querySelector('[data-name="scripts.trill"]')?.getBBox();
   for(let row=p.v;row<=end.v;row++){
    const {box,stave,bars}=frames[row],first=row===p.v,final=row===end.v;
    const x0=first?(tr&&glyph?glyph.x+glyph.width+2:p.x):firstNotes.get(row);
    const boundary=bars.find(x=>x>end.x+6)??stave.x+stave.width;
    const x1=final?Math.min(next?.v===row?next.x:Infinity,boundary)-6:stave.x+stave.width-3;
    if(x1<=x0+4)continue;
    if(tr){
     const y=first&&glyph?glyph.y+4:box.y-5,len=Math.floor((x1-x0)/3.1);
     let d='M'+x0+' '+y;
     for(let a=0;a<len;a++)d+=' q1.55 '+(a%2?3.3:-3.3)+' 3.1 0';
     path(row,d,1.45)
    }else{
     const y=box.y+box.height+10,span=end.v-p.v+1;
     const h=t=>5*(n.wedge==='crescendo'?t:1-t);
     const a=h((row-p.v)/span),b=h((row-p.v+1)/span);
     path(row,'M'+x0+' '+(y-a)+' L'+x1+' '+(y-b)+' M'+x0+' '+(y+a)+' L'+x1+' '+(y+b),1.3)
    }
   }
  }
 }
}

function engraveStaff(s,systems){
 const {abc,indices:events}=asABC(s,systems),holder=document.createElement('div');
 holder.style.cssText='position:absolute;visibility:hidden;left:-20000px;top:0;width:1100px;background:white;color:black;';
 document.body.append(holder);
 try{
  const [tune]=ABCJS.renderAbc(holder,abc,{staffwidth:860,paddingleft:12,paddingright:12,paddingtop:6,paddingbottom:6,
   stretchlast:.78,add_classes:true,oneSvgPerLine:true,responsive:'resize',selectTypes:false,
   format:{measurefont:'Arial 10',partsfont:'Arial 13 bold box',vocalfont:'Arial 12'}});
  const svgs=all('svg',holder).filter(el=>el.querySelector('.abcjs-staff'));
  check(svgs.length===systems.length,'新排五线谱未能对应每行简谱，请检查分行和拍号，或导出 MusicXML。');
  const nodes=svgs.flatMap(svg=>all('.abcjs-note,.abcjs-rest',svg));
  // An ABC invisible rest ("x") advances the music but produces no node.
  // Keep pitches in subsequent bars addressable after an empty insertion.
  const indices=nodes.length===events.length?events:events.filter(([b])=>s.bars[b].rest||s.bars[b].notes?.length);
  if(nodes.length===indices.length){
   nodes.forEach((el,k)=>el.setAttribute('data-pitch',indices[k].join(':')));
   writtenSpans(s,nodes,indices,svgs)
  }
  const lines=svgs.map((svg,i)=>{
   const group=svg.querySelector(':scope > g'),box=group.getBBox();
   const width=Math.ceil(Math.max(884,box.x+box.width+10)),height=Math.ceil(box.height+20);
   svg.setAttribute('viewBox','0 '+(box.y-10)+' '+width+' '+height);
   svg.removeAttribute('style');svg.removeAttribute('width');svg.removeAttribute('height');
   svg.setAttribute('xmlns','http://www.w3.org/2000/svg');svg.setAttribute('class','written');svg.setAttribute('role','img');
   const r=systems[i],desc='新排五线谱，第 '+s.bars[r.start].id+' 至 '+s.bars[r.end].id+' 小节';
   svg.setAttribute('aria-label',desc);svg.querySelector('title')?.remove();
   const positions=all('.abcjs-bar',group).map(e=>e.getBBox()).map(a=>(a.x+a.width/2)/width);
   const count=r.end-r.start+1;
   const edges=positions.length>=count?[.013,...positions.slice(-count)]:null;
   return {svg:svg.outerHTML,width,height,edges,start:r.start,end:r.end}
  });
  return {lines,warnings:(tune.warnings?.length||0)+(nodes.length!==indices.length?1:0)}
 }finally{holder.remove()}
}
function writtenRows(){
 if(view.staff?.score===S())return view.staff;
 const sheet=engraveStaff(S(),rows);
 const aligned=fixedNumbers()?null:notation3.layout(S(),null,sheet.lines.map(l=>l.edges));
 view.staff={score:S(),aligned,...sheet};return view.staff
}
function staffView(){
 if(fixedNumbers()){
  stop();view.hideNumberReference=!view.hideNumberReference;updateSheet();highlight(true);return
 }
 stop();P.generatedStaff=!P.generatedStaff;updateSheet();highlight(true);write()
}
// Only decorate the on-screen staff. Printing and downloads use the clean SVG.
function staffControls(lines){
 const symbols=all('.written',$('music'));
 const make=(tag,attrs)=>{
  const el=document.createElementNS('http://www.w3.org/2000/svg',tag);
  for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v);
  return el
 };
 const s=S();
 for(const [idx,svg] of symbols.entries()){
  const {start,end,edges,width}=lines[idx],box=svg.viewBox.baseVal;
  const x0=box.x,top=box.y,h=box.height;
  svg.setAttribute('viewBox',[x0,top-17,width,h+17].join(' '));
  svg.setAttribute('role','group');
  // ABC places its own numbers next to bar lines. Move them to one
  // interactive row so the first measure, pickups and empty bars work too.
  for(const t of all('.abcjs-bar text,.abcjs-bar-number,[data-name="bar-number"]',svg))if(/^\d+$/.test(t.textContent.trim()))t.remove();
  const stave=svg.querySelector('.abcjs-staff').getBBox();
  for(let b=start;b<=end;b++){
   const f=(b-start)/(end-start+1),x=edges?edges[b-start]*width:stave.x+stave.width*f;
   const id=s.bars[b].id;
   const label=make('g',{'data-bar':b,role:'button',tabindex:0,stroke:'none','aria-label':'第 '+id+' 小节设置'});
   label.append(make('rect',{x:x-4,y:top-17,width:37,height:23,rx:4,fill:'transparent'}));
   const t=make('text',{x,y:top-1,fill:'#506d6d','font-size':13,'font-weight':600});
   t.textContent=id;label.append(t);svg.append(label);
   if(!s.bars[b].rest&&!s.bars[b].notes?.length){
    const plus=make('text',{x:x+((edges?.[b-start+1]??(f+1/(end-start+1)))*width-x)/2,y:stave.y+stave.height/2+6,'font-size':24,'text-anchor':'middle',fill:'#007466'});
    const blank=make('g',{'data-pitch':b+':0'});plus.textContent='+';blank.append(plus);svg.append(blank)
   }
  }
  // ABC groups small grace heads into the following note. Give each its
  // own live hit area without adding controls to the clean staff artwork.
  for(const node of all('[data-pitch]',svg)){
   const [b,i]=node.dataset.pitch.split(':').map(Number),notes=s.bars[b].notes;
   if(notes?.[i-1]?.d!=='g')continue;
   let first=i;while(first>0&&notes[first-1].d==='g')first--;
   const heads=all('.abcjs-notehead',node).slice(notes[i].p==='R'?0:1);
   if(heads.length!==i-first)continue;
   const inverse=node.parentNode.getCTM().inverse();
   const spots=heads.map((head,k)=>{
    const r=head.getBBox(),matrix=inverse.multiply(head.getCTM());
    const center=new DOMPoint(r.x+r.width/2,r.y+r.height/2).matrixTransform(matrix);
    const target=make('g',{'data-pitch':b+':'+(first+k),class:'graceSpot'});
    target.append(make('rect',{class:'pitchTarget',x:center.x-5,y:center.y-8,width:10,height:16,rx:3,fill:'transparent','pointer-events':'all'}));
    return target
   });
   node.after(...spots)
  }
  for(const node of all('[data-pitch]',svg)){
   const [b,i]=node.dataset.pitch.split(':').map(Number),bar=s.bars[b],n=bar.notes?.[i];
   const label=bar.rest?'整小节休止':!n?'录入音符':n.p==='R'?'休止':spelled(n.p);
   node.setAttribute('tabindex','0');node.setAttribute('role','button');
   node.setAttribute('aria-label','第 '+bar.id+' 小节，第 '+(i+1)+' 项，'+label);
   if(node.localName!=='g'||node.classList.contains('graceSpot'))continue;
   const rect=(node.querySelector('.abcjs-notehead')||node).getBBox();
   if(!rect.width)continue;
   const cx=rect.x+rect.width/2,cy=rect.y+rect.height/2;
   node.prepend(make('rect',{class:'pitchTarget',x:cx-10,y:cy-13,width:20,height:26,rx:5,fill:'transparent','pointer-events':'all'}))
  }
 }
}
function showWritten(){
 const fixed=fixedNumbers(),on=fixed||!!P.generatedStaff;
 $('staffView').textContent=fixed?(view.hideNumberReference?'显示对照简谱':'收起对照简谱'):on?'收起新排五线谱':'生成五线谱';
 $('staffToggle').textContent=fixed?(view.hideNumberReference?'显示简谱':'收起简谱'):'收起五线谱';
 $('staffToggle').title=fixed?'显示或收起只读的导入简谱':'正在显示新排的五线谱，点击收起';
 $('staffToggle').hidden=!on;
 if(!on)return false;
 $('pairToggle').hidden=true;$('showRef').hidden=!P.source;$('music').classList.remove('paired');
 try{
  const {lines,warnings,aligned}=writtenRows();
  const lower=fixed?(view.hideNumberReference?null:referenceRows(S(),lines)):aligned;
  $('music').innerHTML=lines.map((l,i)=>'<div class="line regenerated" id="line'+i+'">'+l.svg+(lower?.[i]?.svg||'')+'</div>').join('');
  if(fixed)staffControls(lines);
  pairStatus(warnings?'有演奏记号未能完整排入五线谱，请对照简谱核对。':'');
  return true
 }catch(e){
  pairStatus(e.message||'未能生成预览，可导出 MusicXML。');return false
 }
}
function markWritten(b,i,playing){
 const old=$('music').querySelector('[data-pitch].onStaff');
 if(old)old.classList.remove('onStaff','beingPlayed');
 if(!P?.generatedStaff&&!fixedNumbers())return;
 const selected=$('music').querySelector('[data-pitch="'+b+':'+i+'"]');
 if(selected){selected.classList.add('onStaff');selected.classList.toggle('beingPlayed',playing)}
}
async function staffCanvas(line){
 const canvas=document.createElement('canvas'),im=new Image();
 canvas.width=2600;canvas.height=Math.ceil(canvas.width*line.height/line.width);
 const svg=new DOMParser().parseFromString(line.svg,'image/svg+xml').documentElement;
 svg.setAttribute('xmlns','http://www.w3.org/2000/svg');svg.setAttribute('width',canvas.width);svg.setAttribute('height',canvas.height);
 const url=URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)],{type:'image/svg+xml;charset=utf-8'}));
 try{
  im.src=url;await im.decode();
  const ctx=canvas.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.drawImage(im,0,0,canvas.width,canvas.height);return canvas
 }finally{URL.revokeObjectURL(url)}
}
async function downloadStaff(pair){
 const score=S(),v=view,output=$('pdfProgress'),buttons=all('button',$('mb'));
 const active=()=>$('dialog').open&&output.isConnected&&view===v&&S()===score;
 const progress=t=>{check(active(),'已取消下载');output.textContent=t};
 buttons.forEach(b=>b.disabled=true);
 try{
  progress('正在排版五线谱…');
  await new Promise(r=>setTimeout(r,0));
  if(!active())return;
  const {lines,warnings,aligned}=writtenRows(),crops=new Map();
  const fixed=pair&&fixedNumbers();
  const lower=fixed?referenceRows(score,lines):aligned;
  const printRows=lines.map((line,i)=>{
   const entry={...(pair?lower[i]:{height:8,svg:'<svg/>'}),staff:{page:i+1,box:[0,0,1,1]}};
   crops.set(cropKey(entry),{width:line.width,height:line.height,render:()=>staffCanvas(line)});return entry
  });
  const numbers=pair?(fixed?P.initial:score):null;
  const pdf=await scorePDF.create(score,Object.keys(P.state.flags).length,printRows,crops,progress,numbers);
  if(!active())return;
  const suffix=fixed?'-五线谱与导入简谱对照.pdf':pair?'-新排五线谱与简谱对照.pdf':'-五线谱.pdf';
  download((score.title+'-'+score.part).slice(0,72)+suffix,pdf,'application/pdf');
  output.textContent='已发起下载。'+(warnings?'有记号未能完整排入，请对照简谱复核。':'')
 }catch(e){if(active()){output.textContent='';throw e}}
 finally{buttons.forEach(el=>el.disabled=false)}
}
