function help(){
 modal('简谱工坊 3.0 · 使用说明',
 '<h3>一首曲子，从导入到排练</h3>'+[
 '点“试用练习谱”选方向。用《晨练八小节》对照五线谱原件，或用《合奏练习》试试把简谱排成五线谱。两个练习分别保存，再次选择可接着改。',
 '回到曲库，点“导入五线谱”，选文件、起名并确认乐器。MusicXML 和制谱 JSON 直接读取音符；PDF、图片可实验识谱或配对已有数据。模糊、复杂谱建议先用 Skill 独立转谱。',
 '曲库和曲名旁的箭头从导入的谱指向生成的谱。谱面上方会注明上行是五线谱原件还是新排五线谱。用曲库的“全部方向”筛选。旧曲目缺少来源时显示“来源待确认”，点曲目右侧“••• → 修改标记”即可补充。',
 '点“导入简谱”可选择工程、单曲网页、简谱 PDF、清晰图片或 TXT，也可粘贴数字。核对乐器、中音 1 和拍号后点“生成五线谱”。印刷谱识别为草稿，须核对变调、八度、节奏及奏法。',
 '简谱转五线谱时，点上行五线谱试听和编辑，点下行简谱数字试听导入时的原音。上下两行的对应音会同时亮起，只播放所选版本。下行只读，试听不会改变上行选中的音或播放起点。0 表示休止。扫描件下方是识谱初稿，可点“查看简谱原件”核对。“五线谱 + 导入简谱 PDF”会保留这份对照。',
 '五线谱转简谱时，上方是五线谱原件。点下方数字试听和修改，取消勾选“对照五线谱”即可只看简谱。已有简谱可点“更多 → 生成五线谱”预览。点预览中的音符，选“另存并编辑”即可单独改五线谱。',
 '改过的音符有紫框，小节号旁标“已改”。点“改动”查看和定位，撤销或还原到导入稿后标记消失。排练 PDF 不含编辑标记。',
 '红色叹号旁的数字是当前小节号。点它看说明，用“上一处”和“下一处”切换。点“忽略”隐藏本节当前提示，可从“查看全部”恢复。没有红号的地方也要对照原谱，尤其是音高、调号和奏法。',
 '点可编辑行的音符试听，再点“从这里播放”就能从选中的位置往后听。听全曲或从这里播放时，点可编辑行的其他音符可以跳播。点只读简谱会停止连播，单听所点的音。',
 '点“编辑简谱”或“编辑五线谱”可调整音符。“练习设置”可变速、循环和试听导入稿。“小节”页可插删小节、变拍、换调。“改动”页可定位疑问。有红号也能直接导出，无需先修改或忽略。',
 '点击曲名可修改原谱署名。选音后点“表情记号”加渐强、渐弱、颤音波线或渐慢标记。点“小节”可加速度文字、独奏提示、排练号、双小节线和连续休止。',
 '点击标题改名。等“已自动保存”出现再关闭网页。提示未保存时，请立即在“导出 / 分享”中下载单曲工程。用“保存版本”给重要节点起名，在“更多 → 历史版本”里恢复。不同附件之间不会套用原谱位置和复核记录。',
 '“导出 / 分享”可发单曲网页、直接下载 PDF、生成 MP3 或 WAV。朋友改完需重新导出网页或工程发回。收到后点“导入五线谱”，打开新文件即可，双方不会实时同步。导入备份始终另存副本。',
 '数据保存在当前浏览器的本地曲库。不要依赖隐私模式。清理数据、换电脑或移动网页前请备份曲库。不要在多个标签页同时改同一首。'
 ].map((t,i)=>'<div class="todo"><b>'+(i+1)+'</b><span>'+t+'</span></div>').join('')+row('电脑快捷键')+
 [['1–7 / 0','改音 / 休止'],['← → / ↑ ↓','前后选音 / 升降八度'],['[ ] / .','时值减半或加倍 / 附点'],['Insert / Delete','插入音符 / 删除音符'],['?','标记疑问'],['空格','听本小节，播放中暂停或继续'],['Shift + 空格 / Esc','从选中位置播放 / 停止'],['Ctrl 或 ⌘ + Z / Shift + Z','撤销 / 重做'],['Ctrl 或 ⌘ + S','保存命名版本']].map(([k,t])=>'<div class="entry between"><kbd>'+k+'</kbd><span>'+t+'</span></div>').join('')+
 notice('支持单声部排练分谱，建议使用新版 Chrome 或 Edge。此页面无需联网。六层校验的独立识谱、外部来源、逐页目检和实听须另行完成。国标全文和条款索引见安装包 references 文件夹。')+
 '<div class="actions gap">'+button('license','第三方许可','mini')+button('lame','lamejs 源码','mini')+'</div>')
}
function noteExtra(){
 let n=note();if(!n)return;
 modal('更多奏法与连音组',grid(field('tuplet','连音比例（留空取消）',n.tuplet?.join(':')||'','text','placeholder="如 3:2"')+field('tr','颤音上方辅助音',n.tr||'','text','placeholder="如 A5"'))+
 grid(select('dots','附点个数',[0,1,2,3],n.d.length-1)+field('ntext','短提示',n.text))+'<div class="actions gap">'+ck('tenuto','保持音',n.tenuto)+ck('acc','辅助变音号',n.acc)+'</div>'+
 notice('在一组连音的首音设置比例。3:2 表示三音占两个同类音符的总时长。颤音请填含八度的记谱音名。'),()=>{
  changed(()=>{const n=note();for(const k of ['tenuto','acc'])if($(k).checked)n[k]=true;else delete n[k];
   if(val('tuplet'))n.tuplet=val('tuplet').split(/[:：/]/).map(Number);else delete n.tuplet;
   if(val('tr'))n.tr=val('tr');else delete n.tr;if(val('ntext'))n.text=val('ntext');else delete n.text;
   if(n.d!=='g')n.d=n.d[0]+'.'.repeat(+val('dots'))
  });closeModal()
 })
}
function flag(){
 const k=addr();modal('第 '+bar().id+' 小节 · 第 '+(I+1)+' 项','<label class="field">给队友的疑问<textarea id="question" maxlength="500">'+esc(P.state.flags[k]||'请核对这里的音高和节奏')+'</textarea></label>'+notice('确认后清空文字再保存，即可解除标记。')+(P.state.flags[k]?button('clearflag','解除标记','ghost'):''),
 ()=>{changed(()=>{if(val('question'))P.state.flags[k]=val('question');else delete P.state.flags[k]});closeModal()},'保存疑问');$('question').select()
}
function bindData(){
 chooseFile(acceptData,async f=>{
  let obj=await loadData(f);check(obj.state,'请选择单曲数据');
  modal(fixedNumbers()?'更新五线谱，保留对照简谱':'载入简谱数据','<p>把《'+esc(obj.name)+'》的 '+obj.state.score.bars.length+' 小节应用到当前曲目。保留当前曲名和原谱，旧稿先保存为历史版本。</p>',()=>{
    saveVersion('载入新简谱前');let title=P.name,credit=combineCredits(S().credit,obj.state.score.credit);changed(()=>{P.state=clone(obj.state);if(credit)P.state.score.credit=credit;P.state.mapping=P.state.score.bars.map(()=>null);P.state.score.title=title;P.state.review={};P.state.links={};B=I=0});closeModal();showRef(null,true)
  },'载入')
 })
}
async function action(k,v,el){
 if(['digit','oct','alt','duration','dot','insert','delNote','resetNote','toggle','dyn'].includes(k)){edit(k,v);return}
 if(['all','barPlay','here','original','loop'].includes(k)){await play(k);return}
 switch(k){
 case 'ok':{let f=okAction;let old=el.textContent;el.disabled=true;$('me').hidden=true;
   try{await f?.()}finally{if(el.isConnected){el.disabled=false;el.textContent=old}}break}
 case 'close':closeModal();break;
 case 'edition':await openEdition();break;
 case 'readCredit':await readCredit();break;
 case 'term':{const input=$(el.dataset.target);if(input){input.value=input.value===v?'':v;input.focus()}break}
 case 'expression':expressionModal();break;
 case 'triple':quickTriplet();break;
 case 'splitBar':splitMeasure();break;
 case 'multiRest':restSequence();break;
 case 'help':help();break;
 case 'license':download('第三方许可.txt',decode64($('licenses').textContent),'text/plain');break;
 case 'lame':download('music-lamejs.tgz',decode64($('lamesource').textContent),'application/gzip');break;
 case 'import':importModal();break;
 case 'importNumbers':numberImport();break;
 case 'staffView':staffView();break;
 case 'staffPDF':case 'staffPair':await downloadStaff(k==='staffPair');break;
 case 'staffXML':{
  download((S().title+'-'+S().part).slice(0,72)+'-五线谱.musicxml',staffMusicXML(S()),'application/vnd.recordare.musicxml+xml');
  const message=staffXMLOrderWarning(S(),P.origin);
  if(message){
   const box=$('xmlWarning');box.textContent=message;box.hidden=false;box.scrollIntoView({block:'nearest'})
  }
  break
 }
 case 'blank':importModal(true);break;
 case 'demo':trialDialog();break;
 case 'trial':await openTrial(v,el);break;
 case 'home':home();break;
 case 'editScore':toolsVisible($('inspector').hidden,'note');break;
 case 'inspect':toolsVisible(true,v);break;
 case 'practice':practice($('optionsBar').hidden);reveal(point(B,I));break;
 case 'viewSource':openSource();break;
 case 'backToScore':closeSource();break;
 case 'open':openEditor(table.get(v));break;
 case 'more':more(v);break;
 case 'direction':changeDirection(v);break;
 case 'clearFilters':$('search').value='';$('directionFilter').value='all';library();break;
 case 'preset':{
  let a=({bb:['降 B 调单簧管一',-2,'Bb'],c:['双簧管',0,'C'],eb:['降 E 调中音萨克斯',-9,'Eb']})[v];$('fpart').value=a[0];$('fshift').value=a[1];$('flabel').value=a[2];$('fanchor').value='C4';break}
 case 'rename':{const p=table.get(v);modal('重命名',field('newname','曲名',p.name),async()=>{check(val('newname'),'请输入曲名');p.state.score.title=text(val('newname'));await write(p);library();closeModal()});break}
 case 'duplicate':{let p=clone(table.get(v));modal('另存副本',field('newname','新曲名',p.name+' 副本'),async()=>{check(val('newname'),'请输入曲名');p.state.score.title=val('newname');await add(p,false);closeModal()});break}
 case 'onebackup':{let p=table.get(v);download(p.name+'.jianpu.json',j(p));closeModal();break}
 case 'delete':await remove(v);break;
 case 'backup':download('我的曲库-'+new Date().toISOString().slice(0,10)+'.jianpu.json',j({format:'jianpu-library-3',projects:[...table.values()]}));break;
 case 'restoreDB':chooseFile('.json',async f=>{let o=JSON.parse(await f.text());check(['jianpu-library-3','jianpu-3'].includes(o.format),'请选择整库或单曲工程备份');modal('从备份恢复','<p>将新增 '+(o.projects?.length??1)+' 首曲目。原曲库中的同名内容不会被覆盖。</p>',()=>restoreLibrary(o),'恢复为副本')});break;
 case 'settings':modal('曲目设置与改名',forms(S())+notice('系统按记谱音计算实音。变动移调、调号或中音 1 后，请重新复核。'),()=>{let next=getSettings(S());changed(()=>{P.state.score=next});closeModal()},'保存设置');break;
 case 'history':historyModal();break;
 case 'version':modal('保存一个版本',field('versionName','版本名称','排练稿 '+(P.versions.length+1))+'<p class="gap muted">版本包含简谱、疑问和复核记录。原谱附件由本曲各版本共用。</p>',async()=>{let done=saveVersion(val('versionName'));closeModal();if(await done)toast('版本已记录，可从历史版本中恢复。')},'保存版本');$('versionName').select();break;
 case 'recover':{
  const version=P.versions[+v],target=+v<0?{score:P.initial,flags:{},review:{},links:P.initialLinks||originalLinks(P)}:version.state;
  const protectedCopy=saveVersion('恢复前的自动备份');
  changed(()=>{
   P.state=clone(target);
   if(version?.priorSource){P.state.links={};P.state.review={}}
   B=I=0
  },{restore:true});
  closeModal();showRef(null,true);
  if(await protectedCopy&&await pending)toast(version?.priorSource?'已恢复乐谱。原谱附件已更换，请重新定位与复核。':'已恢复，恢复前的版本仍保留。');
  break
 }
 case 'issues':issueList();break;
 case 'issue':openIssue(+v);break;
 case 'ignoreIssue':dismissIssue(+v);break;
 case 'restoreIssue':restoreIssue(+v);break;
 case 'gotoBar':case 'goto':{let [b,i]=v.split(':').map(Number);choose(b,i,false,k==='gotoBar'?'bar':'note');$('panel').scrollTop=0;break}
 case 'jump':jump(val('jump'));break;
 case 'prev':step(-1);break;case 'next':step(1);break;
 case 'tap':await tap();break;
 case 'pauseToggle':await pauseToggle();break;
 case 'finishPlay':stop();break;
 case 'undo':goHistory(true);break;case 'redo':goHistory(false);break;
 case 'flag':flag();break;case 'clearflag':changed(()=>delete P.state.flags[addr()]);closeModal();break;
 case 'fine':noteExtra();break;
 case 'slur':{let n=note();modal('编辑连奏线',field('slur','从当前音开始，含首音的连续音符数',n.slur||2,'number','min="0"')+notice('填写 0 取消连奏。延音连接下一个同高音，请使用“延音”按钮。'),()=>{changed(()=>{const n=note();if(+val('slur'))n.slur=+val('slur');else delete n.slur});closeModal()});break}
 case 'applyBar':applyBar();break;
 case 'addBar':restructure(B+(v==='after'?1:0),1);break;
 case 'removeBar':modal('删除第 '+bar().id+' 小节','删除后其余小节会重新编号，可用撤销恢复。',()=>{restructure(B,-1);closeModal()},'删除小节');break;
 case 'restBar':modal('改为整小节休止','本小节现有音符将被整节休止替代。',()=>{changed(()=>{clearNotes();delete bar().notes;delete bar().actual;bar().rest=true;I=0;tab='note'});closeModal()});break;
 case 'attach':chooseFile(acceptSrc,async f=>{const owner=P;let src=await sourceFrom(f),credit=await pdfCredits(src);if(!owner||P!==owner)return;modal(fixedNumbers()?'关联简谱附件':'关联原五线谱','将「'+esc(f.name)+'」'+(fixedNumbers()?'作为可查看的简谱附件。导入时的只读简谱和当前五线谱都保持原样。':'用于整首曲子的谱面对照，不改变现有音符。')+'历史版本共用此附件。更换后，原有定位和复核记录不再适用。'+field('attachCredit','原谱署名',combineCredits(S().credit,credit)),async()=>{
  if(P.source)download(P.name+'-换原谱前.jianpu.json',j(P));
  const replaced=P.source?.data!==src.data;
  if((S().credit||'')!==val('attachCredit'))P.state.review={};
  if(val('attachCredit'))S().credit=val('attachCredit');else delete S().credit;
  changeAttachment(P,src);if(fixedNumbers())P.numericSource=true;else delete P.numericSource;
  if(replaced&&!fixedNumbers())P.origin='原谱已更换 · 请重新复核';
  pdfCache=null;loadedPage=0;pnum=1;undo=[];redo=[];syncSource();resetPairs();render();closeModal();
  if(await write())toast('已关联原件。')
 })});break;
 case 'sourceFile':download(P.source.name,decode64(P.source.data),P.source.mime);break;
 case 'nextPage':showRef(pnum+1);break;
 case 'prevPage':showRef(pnum-1);break;
 case 'locate':{
  const owner=P,id=bar().id,link={page:pnum,y:$('originWrap').scrollTop/Math.max(1,$('paper').offsetHeight)};
  const index=firstPos().b;
  P.state.links[B]=link;
  if(index!=null&&!boxValid(P.initialLinks?.[index]))(P.initialLinks??={})[index]=clone(link);
  closeSource();if(await write()&&P===owner)toast('已记住第 '+id+' 小节的原谱位置。');break
 }
 case 'replace':bindData();break;
 case 'reparse':modal('重新试读原谱','当前谱面会先存为历史版本，再尝试读取高音谱号单声部分谱。识谱草稿须逐节校对。',async()=>{
   const active=P,stamp=P.stamp,btn=$('confirm');let p=project(defaultScore(),P.source);p.state.score={...S(),bars:[{id:1,notes:[]}]};if(!p.state.score.credit){const found=await pdfCredits(active.source);if(found)p.state.score.credit=found}await readOptical(p,(a,b)=>btn.textContent='识别 '+a+'/'+b);if(P!==active||P.stamp!==stamp||!$('dialog').open||btn!==$('confirm'))return;
   saveVersion('重新识谱前');P.origin=p.origin;view.edition=availableEdition(P);changed(()=>{P.state=p.state;P.state.mapping=P.state.score.bars.map(()=>null);B=I=0});closeModal();showRef(null,true)
 },'读取草稿');break;
 case 'evidence':evidence();break;
 case 'dropProof':delete P.state.review[v];delete P.state.review.why;write();panel();break;
 case 'evidenceFile':chooseFile(acceptData,async f=>{const q=await loadData(f);check(q.state,'请选择单曲记录');P.state.review[v]=q.state.score;delete P.state.review.why;write();panel();toast(roles[v]+'已载入，差异详见报告。')});break;
 case 'export':stop();exportModal();break;
 case 'share':download(P.name+'-可编辑.html',standalone({token:uid(),open:true,projects:[P]}),'text/html');break;
 case 'raw':download(P.name+'-input.json',j(S()));break;
 case 'project':download(P.name+'.jianpu.json',j(P));break;
 case 'report':exportReport();break;
 case 'mp3':case 'wav':await media(k);break;
 case 'print':case 'printPair':await downloadScore(k==='printPair');break;
 }
}
document.addEventListener('click',async e=>{
 try{
  if($('moreTools').open&&!e.target.closest('#moreTools summary'))$('moreTools').open=false;
  if(e.target.closest('#music .referenceNumbers')){
   const ref=e.target.closest('.refNote');
   if(ref)await auditionReference(ref);
   return
  }
  const a=e.target.closest('[data-do],[data-tab],.note,[data-bar],[data-pitch]');if(!a)return;
  if(a.hasAttribute('data-do'))await action(a.dataset.do,a.dataset.val,a);
  else if(a.hasAttribute('data-tab')){tab=a.dataset.tab;panel();$('panel').scrollTop=0}
  else if(a.hasAttribute('data-pitch')){
   const [b,i]=a.dataset.pitch.split(':').map(Number);
   if(fixedNumbers())await clickPitch(b,i);
   else if(!paused&&(playing==='all'||playing==='here'))await clickPitch(b,i);
   else{
    stop();
    modal('单独编辑五线谱','<p>上方是当前简谱的预览。另存一份「简谱 → 五线谱」曲目后，可以单独改五线谱，保留当前简谱作只读对照。原曲不变。</p>',async()=>{
     const copy=prepareStaffImport(cleanProject(P));
     copy.cursor={b,i};await add(copy);closeModal();await clickPitch(b,i)
    },'另存并编辑')
   }
  }
  else if(a.classList.contains('note'))await clickPitch(+a.dataset.b,+a.dataset.i);
  else if(stats.byBar.has(+a.dataset.bar))openIssue(+a.dataset.bar);
  else{choose(+a.dataset.bar,0,false,'bar');toolsVisible(true,'bar')}
 }catch(e){problem(e)}
});
document.addEventListener('keydown',e=>{
 if($('dialog').open||!P||e.altKey||e.isComposing)return;
 if($('origin').open){
  if((e.key==='ArrowLeft'||e.key==='ArrowRight')&&!$('pager').hidden){e.preventDefault();showRef(pnum+(e.key==='ArrowLeft'?-1:1))}
  return
 }
 if($('moreTools').open){if(e.key==='Escape'){$('moreTools').open=false;e.preventDefault()}return}
 const ref=e.target.closest('#music .refNote');
 if(ref&&e.key!=='Escape'){
  // A focused reference must never send pitch or deletion keys to the staff.
  if(e.key==='Enter'||e.key===' '){
   e.preventDefault();if(!e.repeat)auditionReference(ref).catch(problem)
  }
  return
 }
 if(e.target.matches('[data-bar]')&&e.key===' '){e.preventDefault();if(!e.repeat)e.target.dispatchEvent(new MouseEvent('click',{bubbles:true}));return}
 if(e.key===' '&&!e.shiftKey&&e.target.matches('button,summary')&&e.target.matches(':focus-visible')&&(!playing||e.target.closest('#runButtons')))return;
 try{
  const k=e.key.toLowerCase(),n=note(),q=number(stats.states[B],n);
  if(e.target.closest('.issueCard summary')&&(k==='enter'||k===' '))return;
  if(e.target.matches('input,select,textarea')){if(e.target===$('jump')&&k==='enter'){jump(val('jump'));e.target.blur()}return}
  if(e.metaKey||e.ctrlKey){if(k==='z')goHistory(!e.shiftKey);else if(k==='y')goHistory(false);else if(k==='s')action('version');else return}
  else if(k==='arrowleft'||k==='arrowright')step(k==='arrowleft'?-1:1);
  else if(k==='arrowup'||k==='arrowdown')edit('oct',q.o+(k==='arrowup'?1:-1));
  else if(/^[0-7]$/.test(k))edit('digit',+k);
  else if(k==='?'||k==='？')flag();
  else if(k==='.'||k==='。')edit('dot');
  else if(k==='delete'||k==='backspace')edit('delNote');
  else if(k==='insert')edit('insert','after');
  else if(n&&(k==='['||k===']'))edit('duration',durCodes[durCodes.indexOf(n.d[0])+(k==='['?-1:1)]);
  else if(k===' '){if(!e.repeat){if(e.shiftKey)play('here').catch(problem);else if(playing)pauseToggle();else play('barPlay').catch(problem)}}
  else if(k==='escape'){if(playing)stop();else if(!$('inspector').hidden)toolsVisible(false);else practice(false)}
  else if(k==='enter'&&e.target.matches('.note,[data-bar],[data-pitch]'))e.target.dispatchEvent(new MouseEvent('click',{bubbles:true}));
  else return;
  e.preventDefault()
 }catch(err){problem(err)}
});
$('directionFilter').onchange=library;$('search').oninput=library;$('sort').onchange=library;$('origin').addEventListener('cancel',e=>{e.preventDefault();closeSource()});
$('rate').onchange=stop;$('click').onchange=stop;
$('banner').ondragover=e=>e.preventDefault();$('banner').ondrop=e=>{e.preventDefault();importModal(false,e.dataTransfer.files[0])};
window.addEventListener('beforeprint',printPages);window.addEventListener('afterprint',()=>{$('printArea').replaceChildren()});
window.addEventListener('pagehide',()=>{remember();stop()});
boot().catch(e=>{$('waiting').textContent='无法打开曲库。'+e.message;problem(e)})
