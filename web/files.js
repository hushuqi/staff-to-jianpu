let pdfLib=null,pdfCache=null,refSeq=0,loadedPage=0,pages=0,previewSeq=0;
async function getDoc(source){
 if(source.mime==='application/pdf'){
  if(!pdfLib)pdfLib=(async()=>{
    const moduleSrc=id=>URL.createObjectURL(new Blob([decode64($(id).textContent)],{type:'text/javascript'}));
    const pdf=await import(moduleSrc('pdfmain'));
    await import(moduleSrc('pdfworker'));
    return pdf
  })();
  const lib=await pdfLib;
  const task=lib.getDocument({data:decode64(source.data),isEvalSupported:false,useWorkerFetch:false,useWasm:false,useSystemFonts:true,disableAutoFetch:true,verbosity:0});
  const doc=await task.promise;
  return {pdfDoc:doc,count:doc.numPages,async page(k,w=1800){let p=await doc.getPage(k);let view=p.getViewport({scale:w/p.getViewport({scale:1}).width});if(view.height>5400)view=p.getViewport({scale:5400/p.getViewport({scale:1}).height});
   const c=document.createElement('canvas');c.width=Math.ceil(view.width);c.height=Math.ceil(view.height);
   await p.render({canvasContext:c.getContext('2d'),viewport:view,background:'#fff'}).promise;return c}}
 }
 const bitmap=await createImageBitmap(new Blob([decode64(source.data)],{type:source.mime}));
 return {count:1,async page(k,w=1800){const c=document.createElement('canvas');let scale=Math.min(w/bitmap.width,5100/bitmap.height,2);c.width=bitmap.width*scale;c.height=bitmap.height*scale;let ctx=c.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(bitmap,0,0,c.width,c.height);return c}}
}
// Older projects kept the source coordinates only on their editable bars.
// Recover them by original bar index, skipping any unrelated attachment.
function originalLinks(p){
 const links=clone(initialGuide(p)||{}),size=p.initial.bars.length;
 for(const state of [p.state,...p.versions.filter(v=>!v.priorSource).map(v=>v.state)]){
  if(!state.mapping&&state.score.bars.length!==size)continue;
  for(const [i,link] of Object.entries(state.links||{})){
   const k=state.mapping?state.mapping[i]?.b:+i;
   if(!Number.isInteger(k)||k<0||k>=size||!link)continue;
   if(!links[k]||(!boxValid(links[k])&&boxValid(link)))links[k]=clone(link)
  }
 }
 return links
}
function changeAttachment(p,src){
 if(p.source?.data!==src.data){
   // Keep the historical evidence intact in backups, but never apply it
   // to a different document, even after another export/import.
   for(const v of p.versions)v.priorSource=true;
   p.state.links={};p.state.review={};delete p.initialLinks
 }
 p.source=src
}
function guideFor(k){
 const links=P.state.links;while(k>=0){if(links[k])return links[k];k--}return {page:1,y:0}
}
function syncSource(){
 const has=!!P.source;
 $('attach').textContent=fixedNumbers()?(has?'更换简谱附件':'添加简谱附件'):has?'更换原谱':'添加原谱';
 $('showRef').hidden=!has;$('reparse').hidden=!has||!!P.numericSource||fixedNumbers();
 $('replace').textContent=fixedNumbers()?'从简谱更新五线谱':'载入简谱';
 $('sourceKind').textContent=P.numericSource?'简谱原件':'五线谱原件';
 $('showRef').textContent=P.numericSource?'查看简谱原件':fixedNumbers()?'查看五线谱附件':'查看原谱';
}
function closeSource(){
 refSeq++;$('origin').close();$('paper').hidden=true;
}
function openSource(){
 if(!P?.source)return;
 stop();$('moreTools').open=false;
 $('sourceMark').textContent='第 '+bar().id+' 小节 · 只读';
 $('pager').hidden=true;$('pinSource').hidden=true;
 $('origin').showModal();
 showRef(null,true);
}
async function showRef(page=null,focus=false,where=B){
 if(!P?.source||!$('origin').open)return;
 const seq=++refSeq,guide=guideFor(where),message=$('refMessage'),paper=$('paper'),wrap=$('originWrap');
 const wait=t=>{paper.hidden=true;$('pinSource').hidden=true;message.hidden=false;message.textContent=t};
 wait('正在打开原谱…');
 try{
  pdfCache??=getDoc(P.source);
  const doc=await pdfCache;if(seq!==refSeq||!P||!$('origin').open)return;
  pages=doc.count;let q=clamp(page??(focus?guide.page:pnum),1,pages);pnum=q;
  $('pager').hidden=pages<2;$('pageBack').disabled=q<=1;$('pageNext').disabled=q>=pages;$('pageNo').textContent=q+' / '+pages+' 页';
  if(loadedPage!==q){
    const canvas=await doc.page(q,2100);if(seq!==refSeq||!P||!$('origin').open)return;
    const c=$('originalPage');c.width=canvas.width;c.height=canvas.height;c.getContext('2d').drawImage(canvas,0,0);loadedPage=q;
  }
  message.hidden=true;paper.hidden=false;
  const mark=P.state.links[where]?.box;
  $('pinSource').hidden=!!mark;
  $('spot').hidden=!(mark&&guide.page===q);
  if(mark&&guide.page===q){const [x,y,w,h]=mark;$('spot').style.cssText='left:'+100*x+'%;top:'+100*y+'%;width:'+100*w+'%;height:'+100*h+'%'}
  wrap.scrollTop=focus?Math.max(0,(mark?mark[1]+mark[3]*.5:guide.y)*paper.offsetHeight-(mark?wrap.clientHeight*.5:0)):0;
  wrap.scrollLeft=focus&&mark?Math.max(0,(mark[0]+mark[2]/2)*paper.offsetWidth-wrap.clientWidth/2):0;
 }catch(e){if(seq===refSeq){pdfCache=null;wait('原谱暂时无法显示。可以下载原件查看，或返回简谱继续编辑。')}}
}
const acceptSrc='.pdf,.jpg,.jpeg,.png,.webp',acceptData='.json,.musicxml,.xml,.mxl,.html,.htm',acceptAll=acceptSrc+','+acceptData;
function kind(file){return file.name.toLowerCase().split('.').pop()}
async function sourceFrom(file){
 const mime=({pdf:'application/pdf',png:'image/png',webp:'image/webp',jpg:'image/jpeg',jpeg:'image/jpeg'})[kind(file)];
 check(mime,'请使用 PDF、PNG、JPG 或 WebP');check(file.size<=64*1048576,'单个原谱请控制在 64 MB 内，可拆分导入');
 return {name:file.name,mime,data:encode64(new Uint8Array(await file.arrayBuffer()))}
}
async function loadData(file){
 let ext=kind(file),input;
 if(['html','htm'].includes(ext)){
  // Read only the embedded data block. Never execute the chosen HTML.
  const raw=await file.text(),token='<script id="seed" type="text/plain">',at=raw.indexOf(token);
  check(at!==-1,'请选择 3.0 导出的单曲可编辑网页。旧版可先导出制谱 JSON。');
  const start=at+token.length,content=raw.slice(start,raw.indexOf('<',start)).trim();
  check(/^[A-Za-z0-9+/=]+$/.test(content),'网页中没有可识别的工程数据');
  const seed=unpack(content);
  check(Array.isArray(seed.projects)&&seed.projects.length,'此网页没有内嵌曲目。请从编辑页选择“导出 / 分享”保存最新副本。');
  if(seed.projects.length>1)return {format:'jianpu-library-3',projects:seed.projects};
  return cleanProject(seed.projects[0])
 }
 if(ext==='json'){
  input=JSON.parse((await file.text()).replace(/^\ufeff/,''));
  if(input.format==='jianpu-3')return cleanProject(input);
  if(input.format==='jianpu-library-3')return input;
  check(!input.bars?.some(b=>b.notes?.some?.(n=>n.midi!==undefined)),'请选择 input.json 或工程文件，不要使用 ledger.json');
  return project(input,null,'导入制谱数据')
 }
 if(['musicxml','xml','mxl'].includes(ext)){
  let res=await xml3.parse(file,async names=>{
   const choice=window.prompt('请输入要导入的声部序号\n'+names.map((n,i)=>(i+1)+'　'+n).join('\n'),'1');
   check(+choice>0&&+choice<=names.length&&Number.isInteger(+choice),'未选择有效声部');return +choice-1
  });
  return {...project(res.score,null,'MusicXML 单声部转写。'+res.warnings.join(' ')),conversion:'staff-to-jianpu'}
 }
 throw Error('请选择 MusicXML、MXL 或 2.0 / 3.0 工程数据')
}
function forms(s,only=false){
 return field('ftitle','曲名',s.title,'text','maxlength="100"')+field('fpart','乐器与声部',s.part,'text','maxlength="90"')+
 '<label class="field">原谱署名（作曲、作词、编配等）<textarea rows="1" id="fcredit" placeholder="可按原谱补录，未署名可留空">'+esc(s.credit||'')+'</textarea></label>'+
 (!only&&P?.source?.mime==='application/pdf'?button('readCredit','从原谱读取署名','ghost mini'):'')+
 '<div class="actions gap smallbtn">'+button('preset','降 B 单簧管','','bb')+button('preset','双簧管 / C 调','','c')+button('preset','降 E 萨克斯','','eb')+'</div>'+
 grid(field('fshift','移调半音数',s.transpose,'number')+field('fanchor','中音 1 记谱音',s.anchor)+field('flabel','1 的实音音名',s.label),'n3')+
 grid(select('fsig','五线谱调号',sigOptions(),s.signature)+field('fmeter','起始拍号',s.meter))+
 grid(select('fbeat','速度单位',beatChoices(s.beat),s.beat)+field('fbpm','每分钟拍数',s.bpm,'number'))+
 (only?'':'<label class="field">反复演奏顺序（小节号以空格分开）<textarea id="fplay">'+esc(s.play?.join(' ')||'')+'</textarea></label>')
}
function sigOptions(){return Array.from({length:15},(_,i)=>[i-7,i===7?'无升降':Math.abs(i-7)+(i>7?' 个升号':' 个降号')])}
const unitOptions=[['q','四分音符'],['h','二分音符'],['q.','附点四分音符'],['e','八分音符'],['h.','附点二分音符'],['e.','附点八分音符'],['s','十六分音符'],['w','全音符']];
// Show a less common imported beat without adding more choices to simple scores.
function beatChoices(value){
 return !value||unitOptions.some(([k])=>k===value)?unitOptions:[...unitOptions,[value,durationLabel(value)]]
}
function getSettings(s){
 check(val('ftitle')&&val('fpart'),'请填写曲名和声部');
 const next={...s,title:val('ftitle'),part:val('fpart'),transpose:+val('fshift'),anchor:val('fanchor'),label:val('flabel'),signature:+val('fsig'),meter:val('fmeter'),beat:val('fbeat'),bpm:+val('fbpm')};
 if(val('fcredit'))next.credit=val('fcredit');else delete next.credit;
 if($('fplay')){
   if(val('fplay'))next.play=val('fplay').split(/[, ，、\n]+/).map(Number);else delete next.play
 }
 const normalized=normalize(next);
 check(!mod(pinfo(next.anchor).midi+next.transpose-pinfo(next.label+'4').midi,12),'中音 1 和实音移调关系不符');
 return normalized
}
async function readOptical(p,progress){
 let doc=await getDoc(p.source),bars=[],links={},warnings=[],s=p.state.score;
 let cfg={clef:'treble',meter:s.meter,signature:s.signature};
 try{
  for(let page=1;page<=doc.count;page++){
   progress(page,doc.count);await new Promise(resolve=>setTimeout(resolve,12));
   let c=await doc.page(page,1850),data=c.getContext('2d').getImageData(0,0,c.width,c.height);
   c.width=1;const read=omr3.read(data,cfg);
   if(!read.bars.length)warnings.push('第 '+page+' 页未识别到可靠谱行。');
   for(let {bbox,...bar} of read.bars){
     if(bar.signature!=null)cfg.signature=bar.signature;
     if(bar.meter)cfg.meter=bar.meter;
     links[bars.length]={page,box:bbox,y:bbox?.[1]||0};bars.push(bar)
   }
   warnings.push(...read.warnings)
  }
 }finally{await doc.pdfDoc?.destroy().catch(()=>{})}
 if(!bars.length)throw Error('没有可靠的单声部高音谱行。可改选“仅保存原谱”并手工录入，或配对制谱数据。');
 p.state.links=links;p.state.score=normalize({...s,bars,play:undefined});p.initial=clone(p.state.score);p.origin='识谱草稿 · '+[...new Set(warnings)].join(' ');
 return p
}
function importModal(blank=false,prefile=null){
 let incoming=null,src=null,input=null,matching=null,approved=null,byline='',manualCredit=null,mode='auto',id=++previewSeq;
 modal(blank?'新建简谱':'导入五线谱或工程',
  (blank?'':'<label id="upload"><b>选择文件，或拖到这里</b><small>PDF、照片、MusicXML / MXL、单曲网页或工程 JSON</small><input type="file" id="up" accept="'+acceptAll+'"></label><div id="pickmode" hidden>'+select('method','如何开始',[['auto','实验识谱 · 生成待校对草稿'],['pair','配对已有简谱数据 · 推荐'],['only','仅保存原谱 · 手工录入']],'auto')+'<div id="chooseData" hidden><input id="pairfile" type="file" accept="'+acceptData+'"></div><div id="importtip"></div><details id="creditPreview"><summary>查看原谱页首，核对署名</summary><div id="creditImage"></div></details></div><div id="inmsg"></div>')+
  '<div id="iform">'+forms(defaultScore(),true)+'</div>'+notice('同名曲目也会分开保存。请先核对乐器、移调和调号，设置会影响实音。'),async()=>{
   if(blank){const s=getSettings(defaultScore());await add({...project(s),conversion:'manual'});closeModal();return}
   check(incoming,'请先选择文件');
   if(input?.format==='jianpu-library-3'){await restoreLibrary(input);return}
   if(src){mode=val('method');if(mode==='pair')check(input,'请选择要配对的简谱数据');if(mode==='match')input=matching;if(mode==='approved')input=approved}
   const use=(!src||mode==='pair'||mode==='match'||mode==='approved')?input:null;
   let p=use?clone(use):project(defaultScore(),src,'五线谱原件 · 等待录入');
   if(src){
    changeAttachment(p,src);delete p.numericSource;delete p.generatedStaff;delete p.numberReference;
    p.conversion=mode==='only'?'staff-only':'staff-to-jianpu'
   }
   p.state.score=getSettings(p.state.score);
   if(!use)p.initial=clone(p.state.score);
   if(src&&mode==='auto'){
     const btn=$('confirm'),ver=previewSeq;
     p=await readOptical(p,(k,n)=>btn.textContent='识别 '+k+'/'+n);
     if(!$('dialog').open||btn!==$('confirm')||previewSeq!==ver)return
   }
   if(use&&j(p.state.score)!==j(use.state.score))p.state.review={};
   const added=await add(p);closeModal();
   if(!unsaved.has(added.id)&&p.origin.includes('草稿'))toast('识谱草稿已保存。请核对标红的小节和原谱。')
  },blank?'创建并打开':'保存并打开');
 if(blank){$('ftitle').select();return}
 const message=t=>$('inmsg').innerHTML=notice(esc(t));
 const setForm=(p,title='')=>{
   const s=p?.state?.score||defaultScore();
   $('iform').innerHTML=forms({...s,...(title?{title}:{}),credit:manualCredit??combineCredits(byline,s.credit)},true);
   $('fcredit').oninput=()=>{manualCredit=val('fcredit')}
 };
 $('creditPreview').ontoggle=async()=>{
   const box=$('creditImage'),file=src;
   if(!$('creditPreview').open||!file||box.firstChild)return;
   box.textContent='正在显示原谱页首…';let doc;
   try{
     doc=await getDoc(file);const canvas=await doc.page(1,1500);
     if(file!==src||!box.isConnected)return;
     const page=document.createElement('canvas');page.width=canvas.width;page.height=Math.ceil(canvas.height*.32);
     page.getContext('2d').drawImage(canvas,0,0);box.replaceChildren(page)
   }catch{if(file===src)box.textContent='暂时无法显示页首，可以直接填写署名。'}finally{await doc?.pdfDoc?.destroy().catch(()=>{})}
 };
 const previewMode=()=>{
  const m=val('method');$('chooseData').hidden=m!=='pair';
  $('importtip').innerHTML=notice(m==='auto'?'仅适用于清楚、水平、单声部高音谱号。连线、附点、休止、移调、反复等均需对照原谱，复杂谱建议配对制谱数据。':m==='approved'?'已匹配同一份原谱的人工校订版，包含演奏记号。保存为副本，不影响之前的编辑。':m==='match'?'此文件与本机保存的原谱一致。将沿用已有记录，另建一份副本。':m==='only'?'原谱可随时打开，稍后可手工录入或载入简谱数据。':'选取现有 input.json、工程文件或同一声部 MusicXML，与原谱放在一起。',m==='auto'?'warn':'');
  let t=val('ftitle');setForm(m==='approved'?approved:m==='match'?matching:m==='pair'?input:null,t)
 };
 $('method').onchange=previewMode;
 let pairing=0;
 $('pairfile').onchange=async e=>{
   const file=e.target.files[0],n=++pairing,owner=$('pairfile'),source=src;
   const active=()=>n===pairing&&owner.isConnected&&$('dialog').open&&source===src;
   input=null;if(!file)return;
   try{
    const q=await loadData(file);if(!active())return;
    check(q.state,'请选择单曲工程');input=q;
    if(val('method')==='pair')setForm(q,val('ftitle'))
   }catch(e){if(active())problem(e)}
 };
 let pick=async f=>{
   if(!f)return;let n=++previewSeq;pairing++;incoming=null;input=null;src=null;matching=null;approved=null;byline='';manualCredit=null;$('creditPreview').open=false;$('creditImage').replaceChildren();$('me').hidden=true;$('pickmode').hidden=true;$('iform').hidden=false;$('confirm').disabled=true;
   let title=f.name.replace(/(?:\.jianpu)?\.[^.]+$/i,'');message('正在读取 '+f.name);
   try{
    if(acceptData.split(',').includes('.'+kind(f))){
     let q=await loadData(f);if(n!==previewSeq)return;input=q;
     if(input.format==='jianpu-library-3'){$('iform').hidden=true;message('备份包含 '+input.projects.length+' 首，恢复为独立副本。')}
     else {setForm(input);message(input.origin+' · '+input.state.score.bars.length+' 小节')}
    }else{
     let source=await sourceFrom(f);if(n!==previewSeq)return;src=source;
     byline=await pdfCredits(src);if(n!==previewSeq)return;
     approved=referenceProject(src);
     matching=[...table.values()].sort((a,b)=>b.updated-a.updated).concat(example).find(p=>!p.numericSource&&p.source?.data===src.data);
     $('method').innerHTML=options([...(approved?[['approved','按人工校订版打开 · 推荐']]:[]),...(matching?[['match','使用本机已有记录']]:[]),['auto','实验识谱 · 生成待校对草稿'],['pair','配对已有简谱数据'],['only','仅保存原谱 · 手工录入']],approved?'approved':matching?'match':'auto');
     $('pairfile').value='';$('pickmode').hidden=false;setForm(approved||matching,approved?.name||matching?.name||title);previewMode();message(byline?'已从原谱读取署名，请在下方核对。':'若原谱有署名，请对照页首在下方补录。')
    }incoming=f
   }catch(e){problem(e)}finally{if(n===previewSeq)$('confirm').disabled=false}
 };
 $('up').onchange=e=>pick(e.target.files[0]);
 $('upload').ondragover=e=>e.preventDefault();$('upload').ondrop=e=>{e.preventDefault();pick(e.dataTransfer.files[0])};if(prefile)pick(prefile)
}
async function restoreLibrary(o){
 let a=o.format==='jianpu-library-3'?o.projects:[o];check(Array.isArray(a)&&a.length,'没有曲目');const batch=a.map(cleanProject);
 let ok=true;for(const p of batch)if(!await write(p))ok=false;
 $('directionFilter').value='all';$('search').value='';closeModal();home();if(ok)toast('已恢复 '+batch.length+' 首，保留原有曲目。')
}
