const layers=['独立识谱','逐音逐拍比对','程序复算','网上同版核验','国标逐页检查','成品回读与试听'];
function reviewResult(){
 const r=P.state.review,score=S(),rows=[],pairs=[],unresolved=Object.keys(P.state.flags).length,stale=stats.items.length;
 function comparePair(name,left,right){if(!left||!right)return null;let diff=left===P.initial&&right===score?changes:compare(left,right);pairs.push({name,diff});return diff.length}
 let ab=comparePair('导入稿与第二份读谱',P.initial,r.second),af=comparePair('导入稿与当前稿',P.initial,score),au=comparePair('导入稿与指定参考',P.initial,r.user),fu=comparePair('当前稿与指定参考',r.user,score),fw=comparePair('当前稿与同版外谱',r.web,score),fr=comparePair('当前稿与成品回读',score,r.readback);
 const logged='有记录',missing='核验有限',pending='待确认';
 const put=(state,desc)=>rows.push({name:layers[rows.length],state,desc});
 const blind=r.blind==='yes'&&r.firstReader&&r.secondReader&&r.firstReader!==r.secondReader&&r.second;
 put(!r.read?pending:blind?logged:missing,(r.read||'请记录原谱核对范围。')+(blind?' · 两份独立读谱已登记':' · 缺少双人独立识谱记录'));
 let delta=(ab||0)+af+(au||0)+(fu||0);
 put((delta&&!r.why)||unresolved?pending:ab==null?missing:logged,'导入稿到当前稿 '+af+' 项改动。'+(ab==null?'未比较独立稿。':'两份读谱相差 '+ab+' 项。')+(fu==null?'未提供指定参考。':'与指定参考相差 '+fu+' 项。')+(r.why||''));
 put(stale?pending:stats.ignored.size?'已记录':'已计算',(stale?stale+' 项提示待核对。':'已核算 '+score.bars.length+' 小节的音高、拍数、延音和演奏顺序。')+ignoredSummary());
 const online=fw!=null&&/^https?:\/\/[^\s/]+/.test(r.url||'')&&r.scope&&r.webscope==='same'&&r.web.bars.length===score.bars.length;
 put(fw&&!r.why?pending:online?logged:missing,(online?'已登记外部同版材料。':'离线页不联网。未具备全曲同版证据。')+(r.scope||'')+(r.url?' '+r.url:''));
 put(r.gb?logged:pending,r.gb||'按 GB/T 46845—2025 对照全部谱页，查八度、变音、减时线、连线、休止、变拍和奏法。');
 put(r.heard&&r.render&&fr===0?logged:pending,[r.render||'需逐页查看导出的 PDF。',r.heard||'尚未登记试听。',fr===null?'尚未提供重新读取的记录。':'成品回读差异 '+fr+' 项。'].join(' '));
 const status=rows.some(v=>v.state===pending)?pending:rows.some(v=>v.state===missing)?missing:'六层均有记录';
 return {rows,pairs,status}
}
function ignoredSummary(){return stats.ignored.size?'已忽略 '+stats.ignored.size+' 个小节的提示，保留原有记谱。':''}
function auditPanel(){
 const r=reviewResult();
 return '<div class="between"><h3>当前版本</h3><span class="tag '+(r.status==='待确认'?'warm':'')+'">'+r.status+'</span></div>'+notice('每次修改后复算。导入稿指本工程的起始谱，可能已校订。只有源自首次独立读谱时才能登记为盲读。')+(stats.items.length?'<div class="notesbox">'+issueHtml()+'</div>':'')+r.rows.map((l,i)=>'<div class="entry"><div class="between"><b>'+(i+1)+'　'+l.name+'</b><span class="tag '+(['待确认','核验有限'].includes(l.state)?'warm':'')+'">'+l.state+'</span></div><small>'+esc(l.desc)+'</small></div>').join('')+'<div class="gap">'+grid(button('evidence','登记复核','primary')+button('report','导出报告'))+'</div>'+row('比对材料')+evidenceButtons()+notice('可导入独立转写、指定参考、已核实网谱或成品回读的 JSON / MusicXML。请勿将同一份文件当作独立证据。')
}
const roles={second:'第二份读谱',user:'指定参考',web:'同版网谱',readback:'成品回读'};
function evidenceButtons(){
 return Object.entries(roles).map(([k,name])=>'<div class="between entry"><span>'+name+(P.state.review[k]?' · '+P.state.review[k].bars.length+' 节':'')+'</span><div class="flex smallbtn">'+(P.state.review[k]?button('dropProof','移除','ghost',k):'')+button('evidenceFile',P.state.review[k]?'替换':'导入','',k)+'</div></div>').join('')
}
function evidence(){
 const r=P.state.review;
 let area=(key,label)=>'<label class="field">'+label+'<textarea id="ev-'+key+'" maxlength="5000">'+esc(r[key])+'</textarea></label>';
 modal('登记复核依据',notice('只登记实际完成的检查。修改音乐内容会撤销上次的目检、取舍依据和成品回读，保留原始参考文件。')+
 row('1　独立读谱')+grid(field('ev-firstReader','首次读谱者',r.firstReader)+field('ev-secondReader','第二读谱者',r.secondReader))+ck('blind','两位均独立读谱，事先未看对方结果或参考答案',r.blind==='yes')+area('read','对照原五线谱核过的页码、小节、移调及速度')+
 row('2　版本差异')+area('why','逐项写明小节、采用写法及依据，未解决的音请另标疑问')+
 row('3　自动复算')+notice((stats.items.length?'尚有 '+stats.items.length+' 项提示。':stats.ignored.size?'':'程序检查暂未发现异常')+ignoredSummary())+
 row('4　外部核验')+select('webscope','资料范围',[['none','离线或未找到'],['partial','其他编配或仅局部'],['same','已核实同版同声部全曲']],r.webscope)+field('ev-url','实际查阅的网址',r.url)+area('scope','版本、声部、页码、小节范围或缺失原因')+
 row('5　国标目检')+area('gb','实际检查过的谱页、条款、调整和例外')+
 row('6　回读和试听')+area('render','实际查看的成品文件、页码及回读情况')+area('heard','实际听过的文件、片段、休止与起音核对结果')+notice('第二份读谱、参考谱、网谱和回读结果需在六层校验面板另行导入。离线页不能代替人工查证和音频解码检测。'),()=>{
   for(const k of ['firstReader','secondReader','read','why','url','scope','gb','render','heard'])r[k]=val('ev-'+k);
   r.webscope=val('webscope');r.blind=$('blind').checked?'yes':'no';write();panel();closeModal()
 },'保存记录',true)
}
function exportReport(){
 const r=reviewResult();
 const lines=['# '+S().title+' · '+S().part,...(S().credit?['署名　'+S().credit]:[]),'','校对结果　'+r.status+'　'+fmt(now()),'来源　'+P.origin,'','网页自动核算当前数据。目检、独立读谱、外部依据及试听由复核者填写。没有执行独立的音频解码检测，不代表全曲零错误。',''];
 lines.push('工程起点为导入稿，可能已由制谱人校订。请核实首次识谱版本。','第一读谱者　'+(P.state.review.firstReader||'未登记')+'　第二读谱者　'+(P.state.review.secondReader||'未登记'),'');
 for(const l of r.rows)lines.push('## '+l.name+' · '+l.state,'',l.desc,'');
 lines.push('## 仍需核对','',...issueReport());
 if(stats.ignored.size)lines.push('## 已忽略的提示','',...[...stats.ignored.keys()].map(b=>issueName(b)+'　'+issueShort(b)),'');
 lines.push('## 手动标记的疑问','');
 for(const [k,v] of Object.entries(P.state.flags)){const [b,i]=k.split(':').map(Number);lines.push('第 '+(S().bars[b]?.id??'?')+' 小节，第 '+(i+1)+' 项，'+v)}
 for(const p of r.pairs){
  lines.push('','## '+p.name+' · '+p.diff.length+' 项','');
  for(const d of p.diff)lines.push('第 '+S().bars[d.b].id+' 小节'+(d.k==='音符'?'，第 '+(d.i+1)+' 项':'')+'，'+d.k+'　'+(j(d.old)||'空')+' → '+(j(d.now)||'空'))
 }
 download(S().title+'-六层校对报告.txt',lines.join('\n'),'text/plain')
}
function canPairPrint(){return !!view?.paired?.length&&view.paired.every(r=>view.cache.has(cropKey(r)))}
function pageGroups(printRows,crops,pageLimit){
 const chunks=[];let h=0;
 for(const row of printRows){
  const c=crops?.get(cropKey(row));
  const size=row.height+(c?900*c.height/c.width+9:0);
  if(!chunks.length||h+size>pageLimit){chunks.push([]);h=0}
  chunks.at(-1).push(row);h+=size
 }
 if(crops&&chunks.length>1){
   const last=chunks.at(-1),before=chunks.at(-2);
   if(last.length===1&&before.length>2){
     const cand=[before.at(-1),last[0]];
     const required=cand.reduce((a,row)=>{const c=crops.get(cropKey(row));return a+row.height+900*c.height/c.width+9},0);
     if(required<=pageLimit)last.unshift(before.pop())
   }
 }
 return chunks
}
// Keep ordinary browser printing (Ctrl/Cmd+P) independent of file downloads.
function printPages(){
 if(!P)return;
 const fixed=fixedNumbers(),pairs=!fixed&&isPaired()&&canPairPrint();
 const credit=S().credit||'',creditRows=credit.split(/\r?\n|　/).reduce((sum,t)=>sum+Math.max(1,Math.ceil(t.length/22)),0);
 const limit=Math.max(1,(pairs||fixed?1070:1120)-Math.max(0,creditRows-2)*22);
 let printRows=pairs?view.paired:rows;
 if(fixed){
  // Browser printing is synchronous. Keep the staff SVG and its unedited
  // reference together, omitting the reference only when explicitly hidden.
  try{
   const {lines}=writtenRows();
   const lower=view.hideNumberReference?null:referenceRows(S(),lines);
   printRows=lines.map((line,i)=>{
    const height=900*line.height/line.width+(lower?.[i].height||0)+9;
    const scale=Math.min(1,limit/height);
    return {height:height*scale,svg:'<div class="pairedPrint" style="width:'+scale*100+'%;margin:auto">'+line.svg+(lower?.[i].svg||'')+'</div>'}
   })
  }catch(e){
   $('printArea').textContent='五线谱排版失败。'+e.message;
   return
  }
 }
 const chunks=pageGroups(printRows,pairs?view.cache:null,limit);
 const count=Object.keys(P.state.flags).length,warning=fixed&&!view.hideNumberReference?'对照谱 · 上行五线谱改稿 / 下行导入简谱'+(count?' · '+count+' 处疑问':''):count?'校对样张 · '+count+' 处疑问':'排练分谱';
 $('printArea').innerHTML=chunks.map((r,i)=>{
  return '<section class="printed"><div class="printHead"><div class="printTitle"><h2>'+esc(S().title)+'</h2><b>'+esc(S().part)+'</b></div><div class="printCredit">'+esc(credit).replaceAll('　','<br>')+'</div></div>'+r.map(row=>pairs?'<div class="pairedPrint"><canvas></canvas>'+row.svg+'</div>':row.svg).join('')+'<div class="printFoot pair"><span>'+esc(S().title)+'　·　'+warning+'</span><span>'+(i+1)+' / '+chunks.length+'</span></div></section>'
 }).join('')
 if(pairs)all('.pairedPrint canvas',$('printArea')).forEach((dst,k)=>{
    const src=view.cache.get(cropKey(printRows[k]));
    dst.width=src.width;dst.height=src.height;dst.getContext('2d').drawImage(src,0,0)
 })
}
async function downloadScore(pairs){
 const fixed=fixedNumbers();
 if(fixed&&pairs)return downloadStaff(true);
 const v=view,source=P.source,score=S(),printRows=pairs?v.paired:fixed?notation3.layout(score):rows;
 const count=Object.keys(P.state.flags).length;
 const output=$('pdfProgress'),buttons=all('button',$('mb'));
 const active=()=>$('dialog').open&&output.isConnected&&view===v&&S()===score;
 const progress=t=>{if(!active())throw Error('已取消下载');output.textContent=t};
 buttons.forEach(el=>el.disabled=true);
 try{
  if(pairs){
   check(printRows?.length&&source,'当前曲目尚未对齐五线谱。');
   // A hidden reference or a click during the initial render must not
   // silently downgrade a paired download to a plain score.
   const missing=printRows.filter(r=>!v.cache.has(cropKey(r)));
   if(missing.length){
    progress('正在读取五线谱…');
    const doc=await (pdfCache??=getDoc(source));
    for(const page of new Set(missing.map(r=>r.staff.page))){
     progress('正在读取原谱第 '+page+' 页…');
     const canvas=await doc.page(page,2380);
     for(const row of missing)if(row.staff.page===page&&!v.cache.has(cropKey(row)))v.cache.set(cropKey(row),cropPage(canvas,row));
     canvas.width=1
    }
    attachCrops(v)
   }
  }
  const pdf=await scorePDF.create(score,count,printRows,pairs?v.cache:null,progress);
  if(!active())return;
  const name=(score.title+'-'+score.part).replace(/[\\/:*?"<>|\x00-\x1f]/g,'-');
  const base=Array.from(name).slice(0,70).join('');
  download(base+(pairs?'-五线谱与简谱对照.pdf':fixed?'-简谱当前稿.pdf':'-简谱.pdf'),pdf,'application/pdf');
  output.textContent='已发起下载，请在浏览器的下载列表中查看。'
 }catch(e){if(active()){output.textContent='';throw e}}
 finally{buttons.forEach(el=>el.disabled=false)}
}
function exportModal(){
 const fixed=fixedNumbers(),generated=fixed||P.generatedStaff||!view?.paired;
 const hint=fixed?'单独下载简谱会按当前五线谱生成。对照 PDF 保留下方的导入简谱，重新导入时读取这一行。':
  (generated?'五线谱按当前简谱新排。':'单独五线谱按当前音符新排，对照 PDF 保留原五线谱。')+'简谱 PDF 可重新导入。';
 modal('导出 / 分享',row('直接下载 PDF　·　A4 纵向')+
 '<div class="grid pdfOptions">'+button('print',icon('out')+(fixed?' 简谱 PDF（当前稿）':' 简谱 PDF'),'primary')+button('staffPDF',icon('out')+' 五线谱 PDF','primary')+
 button(generated?'staffPair':'printPair',icon('out')+(fixed?' 五线谱 + 导入简谱 PDF':' 五线谱 + 简谱 PDF'),'wideOption')+'</div>'+
 '<small class="downloadHint">'+hint+'</small><div id="pdfProgress"  class="muted gap" role="status"></div>'+
 row('继续编辑')+grid(button('share','可编辑网页 HTML')+button('project','单曲工程备份'))+
 notice('可编辑网页包含当前曲目、原谱、历史和复核记录。朋友双击就能继续修改。')+
 row('排练音频')+grid(button('mp3','生成 MP3')+button('wav','生成 WAV'))+
 '<p class="muted gap">音频沿用当前试听速度与节拍设置。</p><div id="progress" role="status"></div>'+
 row('交给制谱人')+grid(button('staffXML','五线谱 MusicXML','soft wideOption')+button('report','六层校对报告')+button('raw','仅导出当前音符 JSON'))+'<div id="xmlWarning" class="notice warn" role="status" hidden></div><p class="muted gap">仅音符数据不含原图、版本或疑问。完整复核请发单曲工程备份。</p>')
}
async function media(format){
 stop();
 let area=$('progress'),s=clone(S()),opts=soundOpts(),controls=all('button',$('mb'));controls.forEach(el=>el.disabled=true);
 try{
   area.textContent='正在准备音频…';
   const blob=await music3.render(s,{...opts,format,progress:f=>area.textContent='正在生成 '+format.toUpperCase()+'　'+Math.round(f*100)+'%'});
   download(s.title+'-'+s.part+'-'+Math.round(opts.rate*100)+'%'+(opts.click?'跟拍':'旋律')+'.'+format,blob);area.textContent='生成完毕，请查看浏览器的下载目录。'
 }finally{controls.forEach(el=>el.disabled=false)}
}
