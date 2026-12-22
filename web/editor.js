function practice(show){
 if(!show&&(playing==='loop'||playing==='original'))stop();
 $('optionsBar').hidden=!show;$('practice').setAttribute('aria-expanded',String(show));$('desk').classList.toggle('practiceOpen',show);
}
function guideMessage(){
 if(fixedNumbers()&&!view?.hideNumberReference)return $('inspector').hidden?'点上行五线谱试听和修改，点下行简谱听原音':'点上行选音后按数字键修改，点下行听原音';
 if(!$('inspector').hidden)return '按数字键修改音符，按方向键切换';
 return fixedNumbers()?'点五线谱上的音符，就能试听和修改':'点简谱上的数字，就能试听和修改'
}
function toolsVisible(open,section=tab,position=true){
 $('desk').classList.toggle('isEditing',open);
 $('inspector').hidden=!open;
 $('editScore').textContent=open?'完成编辑':fixedNumbers()?'编辑五线谱':'编辑简谱';
 $('editScore').setAttribute('aria-expanded',String(open));
 $('guideText').textContent=guideMessage();
 if(!position)return;
 if(open){tab=section;panel();$('panel').scrollTop=0;paintRef()}
 const target=point(B,I);reveal(target);
 if(open)fitMobileEditor();
}
function fitMobileEditor(){
 const panel=$('panel');
 panel.style.removeProperty('--panelTrim');
 if($('inspector').hidden||!matchMedia('(max-width:930px)').matches)return;
 // Keep the title and conversion marker visible when the byline, draft
 // warning or controls wrap. Leave enough room to scroll the editor.
 const top=()=>$('inspector').getBoundingClientRect().top;
 const box=$('music').getBoundingClientRect(),gap=box.bottom+8-top();
 if(gap<=0)return;
 const available=Math.max(0,parseFloat(getComputedStyle(panel).maxHeight)-180);
 if(available>0)panel.style.setProperty('--panelTrim',Math.min(Math.ceil(gap),available)+'px');
 if(box.bottom>top())window.scrollBy(0,Math.max(0,Math.min(box.top-6,box.bottom-top()+8)))
}
window.addEventListener('resize',()=>{
 if(!P||$('inspector').hidden||$('dialog').open||$('origin').open)return;
 fitMobileEditor();
 if(!playing)reveal(point(B,I))
});
function openEditor(p){
 stop();P=p;const pos=position(p);B=Number.isInteger(pos.b)?pos.b:0;I=Number.isInteger(pos.i)?pos.i:0;tab='note';undo=[];redo=[];pnum=1;loadedPage=0;pdfCache=null;refSeq++;
 $('home').hidden=true;$('desk').hidden=false;$('saved').textContent=unsaved.has(p.id)||!db?'未写入，请备份':'已自动保存';
 $('from').value=S().bars[0].id;$('to').value=S().bars[Math.min(3,S().bars.length-1)].id;
 $('from').dataset.first=S().bars[0].id;
 $('moreTools').open=false;toolsVisible(false,'note',false);practice(false);syncSource();resetPairs();transportState();
 if(!P.initialLinks&&P.source)P.initialLinks=originalLinks(P);
 $('music').classList.toggle('showPoint',B>0||I>0);$('music').scrollTop=0;$('music').scrollLeft=0;$('panel').scrollTop=0;window.scrollTo(0,0);render();highlight(true);if(!bar().rest&&!bar().notes?.length)toolsVisible(true,'note')
}
function firstPos(b=B,i=I){
 const map=P.state.mapping,bars=S().bars,source=P.initial.bars;
 const origin=map?map[b]?.b:bars.length===source.length?b:null;
 const bar=bars[b],old=source[origin];
 if(!old||!bar)return {b:null,i:null};
 // Whole rests and blank measures each have one display slot but no note array.
 if(!bar.notes?.length||!old.notes?.length){
  const same=!bar.notes?.length&&!old.notes?.length&&!!bar.rest===!!old.rest;
  return {b:origin,i:same&&i===0?0:null}
 }
 const index=map?map[b].notes[i]:bar.notes.length===old.notes.length?i:null;
 return {b:origin,i:old.notes[index]?index:null}
}
function firstNote(){const p=firstPos();return P.initial.bars[p.b]?.notes?.[p.i]}
function mapping(){return P.state.mapping??=S().bars.map((b,k)=>({b:k,notes:(b.notes||[]).map((_,i)=>i)}))}
function clearNotes(restCount=1){
 if(bar().notes?.length)adjustSpans(B,0,bar().notes.length,restCount);
 else if(restCount>1)adjustSpans(B,1,0,restCount-1);
 const m=mapping()[B];if(m)m.notes=[];
 const keys=Object.keys(P.state.flags).filter(k=>k.startsWith(B+':'));
 if(keys.length){const note=keys.map(k=>P.state.flags[k]).join(' / ');keys.forEach(k=>delete P.state.flags[k]);P.state.flags[B+':0']=note}
}
function stateNow(){return {state:clone(P.state),B,I}}
function changed(fn,{tap:preview=false,restore=false}={}){
 stop();const before=stateNow();let old=JSON.stringify(before.state.score);
 try{
  fn();
  const norm=normalize(S());P.state.score=norm;
  if(!restore&&old!==j(norm)){
   const r=P.state.review||{};
   for(let k of ['read','why','gb','heard','render','readbackNote','accept','readback'])delete r[k];
   P.state.review=r
  }
  if(j(before.state)===j(P.state)){
   if(restore){render();highlight(true);remember()}
   return
  }
  undo.push(before);if(undo.length>60)undo.shift();redo=[];render();write();highlight(true);if(preview)tap();
 }catch(e){P.state=before.state;B=before.B;I=before.I;render();throw e}
}
function goHistory(back){
 let a=back?undo:redo,b=back?redo:undo;if(!a.length)return;
 stop();b.push(stateNow());let x=a.pop();P.state=x.state;B=x.B;I=x.I;render();write();highlight(true);showRef(null,true)
}
function render(){
 const s=S();B=clamp(B,0,s.bars.length-1);I=clamp(I,0,Math.max(0,(bar().notes?.length||0)-1));
 const shift=s.bars[0].id-Number($('from').dataset.first);
 if(shift){
   for(const id of ['from','to'])if(val(id)!=='')$(id).value=Number(val(id))+shift;
   $('from').dataset.first=s.bars[0].id
 }
 stats=audit(s,P.state.ignored);
 // Drop expired dismissals so a later edit cannot silently hide a new issue.
 if(P.state.ignored){
   for(const k of Object.keys(P.state.ignored))if(!stats.ignored.has(+k))delete P.state.ignored[k];
   if(!stats.ignored.size)delete P.state.ignored
 }
 restoreNoteLinks(P.initial,s,P.state.mapping);
 view.edits=editorChanges(P.initial,s,P.state.mapping);changes=view.edits.changes;
 rows=notation3.layout(s);
 updateSheet();
 document.title=s.title+' · 简谱工坊';$('name').innerHTML='<span class="truncate">'+esc(s.title)+'</span>'+icon('edit');
 // The conversion is permanent project metadata, separate from the current view.
 const dir=listedDirection(P);
 $('pieceDirection').innerHTML=directionTag(dir);
 $('pieceDirection').title=dir==='staff-to-jianpu'?'导入五线谱，转写为简谱':dir==='jianpu-to-staff'?'导入简谱，生成五线谱':dir==='unknown'?'在曲库点这首曲子右侧的“••• → 修改标记”可补充来源':conversionLabels[dir];
 $('byline').textContent=s.credit||'';$('byline').hidden=!s.credit;
 $('byline').title=s.credit?'编辑署名　'+s.credit:'编辑署名';
 $('edition').hidden=!view?.edition;
 $('part').classList.toggle('isDraft',P.origin.includes('识谱草稿'));
 $('part').textContent=(P.origin.includes('识谱草稿')?'识谱草稿 · ':'')+s.part+'　1 = '+spelled(s.label)+'　'+s.meter+'　'+s.bars.length+' 小节';
 $('undo').disabled=!undo.length;$('redo').disabled=!redo.length;
 const nFlags=Object.keys(P.state.flags).length;
 const counts=[changes.length?changes.length+' 项改动':'',nFlags?nFlags+' 处疑问':''].filter(Boolean).join(' · ');
 $('stats').innerHTML=counts?button('inspect',(changes.length?icon('edit'):'')+counts+(changes.length?icon('right'):''),changes.length?'seeChanges':'ghost','changes'):'';
 $('changeCount').hidden=!changes.length;$('changeCount').textContent=changes.length;
 $('foot').textContent=P.origin+'　·　离线保存到当前浏览器。重要修改请保存版本并导出工程。';
 $('foot').hidden=!(P.origin.includes('草稿')||P.origin.includes('等待录入')||P.origin.startsWith('MusicXML')||P.origin.includes('请重新复核'));
 highlight(false);panel()
}
function point(b,i){return view?.byCurrent?.get(b+':'+i)?.node||$('music').querySelector('[data-bar="'+b+'"]')}
function reveal(g,peer){
 if(!g||!g.isConnected||$('music').clientWidth===0)return;
 if(!peer&&fixedNumbers())peer=view.byCurrent?.get(g.dataset.pitch||g.dataset.b+':'+g.dataset.i)?.ref;
 const box=$('music'),r=box.getBoundingClientRect();
 const bounds=node=>(node.querySelector('.pitchTarget,.hitbox')||node).getBoundingClientRect();
 const a=bounds(g),other=peer?.isConnected?bounds(peer):a;
 const system=g.closest('.compareLine,.regenerated');
 const line=system?.getBoundingClientRect();
 let top=Math.min(a.top,other.top),bottom=Math.max(a.bottom,other.bottom);
 if(line&&line.height<=r.height&&(!peer||system.contains(peer))){
  if(line.top<r.top-1||line.bottom>r.bottom+1)box.scrollTop+=line.top-r.top-8
 }else{
  if(bottom-top>r.height-20){top=a.top;bottom=a.bottom}
  if(top<r.top+8||bottom>r.bottom-10)box.scrollTop+=(top+bottom-r.top-r.bottom)/2
 }
 let left=Math.min(a.left,other.left),right=Math.max(a.right,other.right);
 if(right-left>box.clientWidth-22){left=a.left;right=a.right}
 if(left<r.left+6||right>r.left+box.clientWidth-12)box.scrollLeft+=(left+right)/2-r.left-box.clientWidth*.45
}
function highlight(scroll){
 $('original').disabled=!P.initial.bars[firstPos().b];
 $('original').title=$('original').disabled?'新增小节无对应初稿':'试听对应的初稿小节';
 transportPosition();$('guideText').textContent=guideMessage();$('music').querySelector('.selected')?.classList.remove('selected');let n=point(B,I);n?.classList.add('selected');paintRef();$('jump').value=bar().id;if(scroll){reveal(n);remember()}
}
function choose(b,i=0,listen=false,nt=tab){
 if(b<0||b>=S().bars.length)return;
 stop();B=b;I=clamp(i,0,Math.max(0,(bar().notes?.length||0)-1));tab=nt;highlight(true);panel();if(listen)tap()
}
function step(n){
 $('music').classList.add('showPoint');
 let b=B,i=I+n;
 if(i<0){--b;i=(S().bars[b]?.notes?.length||1)-1}
 else if(i>=(bar().notes?.length||1)){b++;i=0}
 choose(b,i,true,'note')
}
function jump(id){check(id!=='','请输入要跳转的小节号');let pos=S().bars.findIndex(b=>b.id===Number(id));check(pos!==-1,'没有这个小节号');choose(pos,0,false);$('music').classList.add('showPoint')}
const playModes={all:'全曲',barPlay:'本小节',here:'从这里播放',loop:'循环',original:'导入稿'};
let paused=false,cursor=null,session=0,previewTimer;
function clearPlaybackNotes(){
 for(const el of view?.sounding||[])el.classList.remove('playing');
 if(view)view.sounding=[];
 $('music').classList.remove('syncActive')
}
function showPlaybackStep(b,i,original,scroll=true){
 const pair=(original?view.byOriginal:view.byCurrent).get(b+':'+i);
 const {node,ref}=pair||{};
 for(const el of view.sounding||[])el.classList.remove('playing');
 view.sounding=[node,ref].filter(Boolean);
 for(const el of view.sounding)el.classList.add('playing');
 // Both rows follow one audio event. The edit selection and start position stay put.
 if(fixedNumbers())$('music').classList.add('syncActive');
 else paintRef(pair?.b??-1,pair?.i??-1,true);
 const primary=original&&ref?ref:node;
 if(scroll&&primary)reveal(primary,primary===ref?node:ref)
}
function previewStep(b,i,original){
 showPlaybackStep(b,i,original);
 const ticket=session;
 previewTimer=setTimeout(()=>{
  if(ticket!==session)return;
  clearPlaybackNotes();transportPosition()
 },900)
}
async function tap(){
 stop();
 try{
  if(fixedNumbers())previewStep(B,I,false);
  if(note())await music3.tap(number(stats.states[B],note()).midi)
 }catch(e){problem(e)}
}
async function auditionReference(g){
 if(!fixedNumbers()||!view?.refStates)return;
 // These indices belong to the original, even after staff bars are moved or deleted.
 const b=+g.dataset.refB,i=+g.dataset.refI,bar=P.initial.bars[b],state=view.refStates[b];
 if(!bar||!state)return;
 const n=bar.rest?null:bar.notes?.[i],midi=number(state,n).midi;
 stop();g.focus({preventScroll:true});previewStep(b,i,true);
 const label=n?compact(n,state):bar.rest?'整小节休止':'空小节';
 $('playAdvice').textContent='对照简谱 · '+label;
 if(midi)await music3.tap(midi)
}
function locationText(b,i,s=S()){
 const measure=s.bars[b],item=measure?.notes?.[i];
 if(!measure)return '';
 const label=measure.rest?'整小节休止':!item?'空小节':'第 '+(i+1)+(item.p==='R'?' 位（休止）':' 音');
 return '第 '+measure.id+' 小节 · '+label
}
function transportPosition(){
 if(!P)return;
 const on=!!playing;
 if(!on){
   const where=locationText(B,I);
   $('playLocation').textContent=where;
   $('here').title='从'+where+'往后听，按演奏顺序播到曲末';
   $('playAdvice').textContent=fixedNumbers()?(view.hideNumberReference?'点五线谱音符试听、选起点':'点上行选起点，点下行听原音'):'点数字试听单音、选起点';
 }else if(cursor){
   const {b,i}=cursor;
   $('playLocation').textContent=locationText(b,i,playing==='original'?P.initial:S());
   $('playAdvice').textContent=paused?'已暂停 · '+playModes[playing]:playing==='all'||playing==='here'?(fixedNumbers()?'播放中 · 点上行可跳播':'播放中 · 点数字可跳播'):'正在听'+playModes[playing];
 }
}
function transportState(){
 const active=!!playing;
 $('startButtons').hidden=active;$('runButtons').hidden=!active;
 $('pauseToggle').disabled=false;
 $('pauseToggle').innerHTML=paused?icon('play')+'继续播放':icon('pause')+'暂停';
 $('playInfo').classList.toggle('now',active);
 $('loop').classList.toggle('pick',playing==='loop');
 $('original').classList.toggle('pick',playing==='original');
 transportPosition()
}
function stop(){
 clearTimeout(previewTimer);
 session++;music3.stop();playing='';paused=false;cursor=null;
 clearPlaybackNotes();
 if(P&&view){paintRef();transportState()}
}
async function pauseToggle(){
 if(!playing||$('pauseToggle').disabled)return;
 const ticket=session,next=!paused;$('pauseToggle').disabled=true;
 try{
   const ok=await music3.setPaused(next);
   if(ticket!==session)return;
   if(!ok){stop();return}
   paused=next;transportState();
   if(!paused&&cursor)showPlaybackStep(cursor.b,cursor.i,playing==='original')
 }catch(e){if(ticket===session){stop();problem(e)}}
 finally{if(ticket===session)$('pauseToggle').disabled=false}
}
function soundOpts(){return {rate:+val('rate'),click:$('click').checked,order:true}}
async function play(which){
 const same=playing===which;stop();if(same)return;
 const ticket=session,orig=which==='original',s=orig?P.initial:S(),here=which==='here',full=which==='all'||here;
 let a=orig?firstPos().b:B,b=a;check(s.bars[a],'此小节无对应初稿');
 if(which==='loop'){
   a=S().bars.findIndex(x=>x.id===+val('from'));b=S().bars.findIndex(x=>x.id===+val('to'));
   check(a>=0&&b>=a&&val('from')!==''&&val('to')!=='','请填写正确的循环小节号，起点不可在终点后面')
 }
 playing=which;
 cursor={b:which==='all'?(s.play?.length?s.bars.findIndex(x=>x.id===s.play[0]):0):a,i:here?I:0};
 transportState();
 try{await music3.play(s,{...soundOpts(),order:full,...(full?{}:{from:a,to:b}),...(here?{startAt:{b:B,i:I}}:{}),loop:which==='loop',onstep:(x,y)=>{
    if(ticket!==session)return;
    cursor={b:x,i:y};transportPosition();
    showPlaybackStep(x,y,orig)
 },onend:()=>{if(ticket===session)stop()}})}catch(e){if(ticket===session){stop();problem(e)}}
}
async function clickPitch(b,i){
 const seek=!paused&&(playing==='all'||playing==='here');
 $('music').classList.add('showPoint');
 choose(b,i,!seek,'note');
 if(seek)await play('here');
 else toolsVisible(true,'note')
}
function choices(k,pairs,v,cl='n4',disabled=false){
 return grid(pairs.map(a=>{let [x,t]=Array.isArray(a)?a:[a,a];return button(k,esc(t),String(x)===String(v)?'pick':'',x,disabled?'disabled':'')}).join(''),cl)
}
const row=(label,right='')=>'<div class="between row"><span>'+label+'</span>'+right+'</div>';
const durationNames=[['w','全音符'],['h','二分'],['q','四分'],['e','八分'],['s','十六分'],['t','三十二分'],['x','六十四分'],['g','倚音']];
function notePanel(){
 const n=note(),st=stats.states[B],q=number(st,n),flag=P.state.flags[addr()],c=stats.counts[B];
 const top='<div class="between smallbtn"><b>第 '+bar().id+' 小节'+(n?' · 第 '+(I+1)+' 项':'')+editTag(view.edits.notes.get(addr()))+'</b><div class="flex">'+button('prev',icon('left'),'','','aria-label="上一音"')+button('next',icon('right'),'','','aria-label="下一音"')+'</div></div>';
 const pitchText=n&&q.d?'记谱 '+spelled(n.p)+'　实音 '+tone(q.midi):'';
 let details=top+issueCard(B)+'<div class="readout between"><div><strong>'+(!n?(bar().rest?'整小节休止':'待录入'):compact(n,st))+'</strong><small>'+pitchText+'</small></div>'+button('tap',icon('listen')+' 试听','mini','',q.d?'':'disabled')+'</div>';
 if(fixedNumbers()){
  const ref=firstNote(),pos=firstPos();
  const original=ref?compact(ref,view.refStates[pos.b])+(ref.p==='R'?'':' · '+spelled(ref.p))+' · '+durationLabel(ref.d,ref.p==='R'):P.initial.bars[pos.b]?.rest?'整小节休止':'无对应音符';
  details+='<div class="originalPitch">导入稿　'+esc(original)+'</div>'
 }
 details+=row('音符','<small>'+(n?'0 为休止':'点数字开始录入')+'</small>')+choices('digit',[1,2,3,4,5,6,7,0],n?q.d:null,'n8');
 if(n)details+=row('音区','<small>↑ ↓ 升降八度</small>')+choices('oct',[[-2,'倍低'],[-1,'低音'],[0,'中音'],[1,'高音'],[2,'倍高']],q.d?q.o:null,'octaves',!q.d)+
 row('升降记号')+choices('alt',[['key','随调'],[-1,'♭ 降'],[0,'♮ 本位'],[1,'♯ 升']],!q.d?null:q.a===defAlt(st,q.d)?'key':q.a,'n4',!q.d)+
 row('时值',button('dot','附点'+(n.d.length>1?' ×'+(n.d.length-1):''),n.d.length>1?'pick mini':'mini','',n.d==='g'?'disabled':''))+choices('duration',durationNames,n.d[0])+
 row('连线与奏法')+grid(button('toggle','延音',n.tie?'pick':'','tie')+button('slur',n.slur?'连奏 ×'+n.slur:'连奏',n.slur?'pick':'')+button('toggle','重音',n.accent?'pick':'','accent')+button('toggle','断音',n.staccato?'pick':'','staccato'),'n4')+
 '<div class="grid" style="margin-top:7px"><select id="dynamic" aria-label="力度">'+options([['','力度 · 未标'],...dyns],n.dyn||'')+'</select>'+button('expression','表情记号',n.wedge||n.trillSpan||n.text?'pick':'')+'</div>'+
 '<div class="grid" style="margin-top:7px">'+button('triple','三连音',n.tuplet?.join(':')==='3:2'?'pick':'','','title="选中一组三连音的首音，再点此处"')+button('fine','更多奏法 / 连音组')+'</div>';
 details+='<div class="rule"></div>'+grid(button('insert','前插音','','before')+button('insert','后插音','','after')+button('delNote','删音','danger','',n?'':'disabled'),'n3')+
 '<div class="gap">'+grid(button('flag',icon('flag')+(flag?'查看疑问':'标记疑问'),flag?'warm':'')+button('resetNote','还原此音','','',firstNote()&&n?'':'disabled'))+'</div>';
 if(I>0&&n)details+=button('splitBar','从此音分节','ghost mini');
 if(flag)details+=notice(esc(flag),'warn');
 if(!stats.byBar.has(B)&&!stats.ignored.has(B))details+=notice('本小节　'+beatText(c.got)+' / '+beatText(c.want)+' 拍　✓');
 return details
}
function barPanel(){
 let b=bar(),st=stats.states[B];return '<h3>第 '+b.id+' 小节'+editTag(view.edits.bars.get(B))+'</h3>'+issueCard(B)+grid(field('bmark','排练号',b.mark)+field('bending','跳房子',b.ending))+
 grid(field('bmeter','拍号（仅本节）',st.meter,'text','placeholder="'+(stats.states[B-1]?.meter??S().meter)+'"')+select('bsig','调号',[['','沿用'],...sigOptions()],b.signature??''))+
 grid(field('bbpm','速度',b.bpm??'','number','placeholder="'+st.bpm+'"')+select('bbeat','速度单位',[['','沿用'],...beatChoices(b.beat)],b.beat||''))+
 grid(field('banchor','中音 1 记谱音',b.anchor||'','text','placeholder="'+st.anchor+'"')+field('blabel','1 的实音',b.label||'','text','placeholder="'+st.label+'"'))+
 (B===0?field('bfirst','首小节编号（弱起可填 0）',b.id,'number','min="0" step="1"'):'')+
 field('bactual','弱起 / 不完全小节长度（四分音符数）',b.actual??'','text','placeholder="完整小节留空"')+field('btext','小节上方文字',b.text,'text','placeholder="速度、独奏或其他提示" maxlength="64"')+termChoices('btext',['Andante','Solo','Tutti','rit.','a tempo'])+
 '<div class="actions gap">'+ck('brs','反复起',b.repeat_start)+ck('bre','反复止',b.repeat_end)+ck('bbr','另起行',b.break_before)+ck('bdbl','节前双线',b.double)+'</div>'+
 '<div class="gap">'+button('applyBar','应用小节设置','primary')+'</div>'+notice('拍号只改本小节，下一小节保留原拍号。调号和速度仍从本节起生效。改调号保留已录入的实际音高。')+
 row('调整小节')+grid(button('addBar','前插空小节','','before')+button('addBar','后插空小节','','after')+button('restBar','整小节休止')+button('multiRest','连续休止'))+button('removeBar','删除此小节','ghost mini danger')+
 '<p class="muted gap">插入或删除后会重排编号。请核对连线、排练号与反复顺序。</p>'
}
function flagEntries(){return Object.entries(P.state.flags).map(([k,v])=>{let [b,i]=k.split(':').map(Number);return '<div class="entry">'+button('goto','第 '+(S().bars[b]?.id??'?')+' 小节 · 第 '+(i+1)+' 项　'+esc(v),'ghost',k)+'</div>'}).join('')}
function showValue(v,state){
 if(v===true)return '有';
 if(v===undefined)return '无';if(!v?.p)return esc(typeof v==='string'?v:j(v));
 const pitch=v.p==='R'?'休止 0':compact(v,state)+'（'+spelled(v.p)+'）';
 return esc(pitch+' · '+durationLabel(v.d,v.p==='R')+' '+Object.entries(v).filter(([k])=>!['p','d'].includes(k)).map(([k,x])=>({slur:'连奏',tie:'延音',staccato:'断音',accent:'重音',dyn:'力度',tenuto:'保持',tuplet:'连音',tr:'颤音',text:'标注',trillSpan:'颤音波线项数',wedge:'力度变化',wedgeSpan:'力度变化项数',acc:'辅助变音'}[k]||k)+(x===true?'':' '+x)).join(' '))
}
function diffHtml(d){
 const title={part:'声部',credit:'署名',anchor:'中音 1',transpose:'移调',meter:'拍号',beat:'速度单位',bpm:'速度',signature:'调号',label:'实音',play:'演奏顺序'};
 const place=d.scope?'第 '+S().bars[d.b].id+' 小节 · ':'曲目 · ';
 const label=d.scope==='note'?(d.old?'':'新增')+'第 '+(d.i+1)+' 项':title[d.k]||d.k;
 const action=d.scope==='bar'?'gotoBar':d.scope==='note'?'goto':'settings';
 const old=showValue(d.old,view.refStates[d.sourceBar]),now=showValue(d.now,stats.states[d.b]);
 const beforeAfter='<div class="editValue"><span>原稿</span><span>'+old+'</span></div><div class="editValue current"><span>当前</span><span>'+now+'</span></div>';
 return '<div class="entry changeEntry">'+button(action,esc(place+label)+icon('right'),'ghost',d.b+':'+d.i)+beforeAfter+'</div>'
}
function panel(){
 let h=$('panel'),pos=h.scrollTop;
 all('[data-tab]').forEach(e=>e.classList.toggle('on',e.dataset.tab===tab));
 h.innerHTML=tab==='note'?notePanel():tab==='bar'?barPanel():tab==='changes'?'<h3>待确认的疑问</h3>'+(flagEntries()||'<small>暂无疑问</small>')+row('与初稿相比 · '+changes.length+' 项')+'<small>点下方位置跳转。还原后，紫色标记会消失。</small>'+changes.slice(0,180).map(diffHtml).join('')+(changes.length>180?'<p>其余差异见导出的报告。</p>':''):auditPanel();
 h.scrollTop=pos;if($('dynamic'))$('dynamic').onchange=()=>edit('dyn',val('dynamic'))
}
function reindex(b,i,delta,whole=false){
 const maps=mapping();
 if(whole)maps.splice(b,delta<0?1:0,...(delta>0?[null]:[]));
 else if(maps[b])maps[b].notes.splice(i,delta<0?1:0,...(delta>0?[null]:[]));
 let old=P.state.flags,next={};
 for(let [k,v] of Object.entries(old)){
  let [x,y]=k.split(':').map(Number);
  if(whole&&x>=b){if(delta<0&&x===b)continue;x+=delta}
  else if(!whole&&x===b&&y>=i){if(delta<0&&y===i)continue;y+=delta}
  next[x+':'+y]=v
 }
 P.state.flags=next;
 if(whole){
   for(const key of ['links','ignored']){
     if(!P.state[key])continue;
     const moved={};
     for(const [k,v] of Object.entries(P.state[key])){
       if(delta<0&&+k===b)continue;
       moved[+k>=b?+k+delta:+k]=v
     }
     P.state[key]=moved
   }
 }
}
function edit(kind,v){
 if($('inspector').hidden)toolsVisible(true,'note');
 changed(()=>{
 let b=bar(),n=note(),st=stats.states[B],q=number(st,n);
 if(kind==='digit'){
  if(!n){const m=mapping()[B];if(m)m.notes=[null];delete b.rest;b.notes=[{p:makePitch(st,+v),d:'q'}];I=0;return}
  if(+v===q.d)return;
  n.p=makePitch(st,+v,q.o);
  if(!+v)for(let k of ['tr','tenuto','staccato','tie','slur','acc','accent','trillSpan'])delete n[k]
 }else if(kind==='insert'){
  if(b.rest){mapping();delete b.rest;b.notes=[]}
  const i=b.notes.length?I+(v==='after'?1:0):0;
  if(b.notes.length)adjustSpans(B,i,0,1);
  reindex(B,i,1);b.notes.splice(i,0,{p:n?.p||makePitch(st,1),d:n?.d||'q'});I=i
 }else if(n){
  if(kind==='oct'&&q.d)n.p=makePitch(st,q.d,clamp(+v,-3,3),q.a);
  if(kind==='alt'&&q.d)n.p=makePitch(st,q.d,q.o,v==='key'?defAlt(st,q.d):+v);
  if(kind==='duration'&&v)n.d=v+(v==='g'?'':n.d.slice(1));
  if(kind==='dot'&&n.d!=='g')n.d=n.d.length>=2?n.d[0]:n.d+'.';
  if(kind==='toggle'){check(q.d,'请先选择有音高的音符');if(n[v])delete n[v];else n[v]=true}
  if(kind==='dyn'){if(v)n.dyn=v;else delete n.dyn}
  if(kind==='resetNote'&&firstNote())b.notes[I]=clone(firstNote());
  if(kind==='delNote'){
   adjustSpans(B,I,1,b.notes.length===1?1:0);
   reindex(B,I,-1);b.notes.splice(I,1)
  }
 }
 },{tap:['digit','oct','alt','duration','insert'].includes(kind)})
}
function applyBar(){changed(()=>{
 if(B===0&&$('bfirst')){
  const first=Number(val('bfirst')),s=S(),delta=first-s.bars[0].id;
  check(val('bfirst')!==''&&Number.isSafeInteger(first)&&first>=0&&Number.isSafeInteger(first+s.bars.length),'首小节编号请填 0 或正整数');
  if(delta){
   s.bars.forEach((m,i)=>m.id=first+i);
   if(s.play)s.play=s.play.map(id=>id+delta)
  }
 }
 setBarMeter(S(),B,val('bmeter'),stats.states);
 const b=bar();for(const k of ['mark','ending','text','beat','actual','bpm','signature','anchor','label']){
  let v=val(k==='signature'?'bsig':'b'+k);if(v)b[k]=['bpm','signature'].includes(k)?+v:(String(b[k])===v?b[k]:v);else delete b[k]
 }
 for(const [k,id] of [['repeat_start','brs'],['repeat_end','bre'],['break_before','bbr'],['double','bdbl']])if($(id).checked)b[k]=true;else delete b[k]
 });toast('已应用小节设置')}
function restructure(at,delta){
 const start=S().bars[0].id;
 changed(()=>{
  const seq=S().bars;
  check(delta>0||seq.length>1,'请保留至少一个小节');reindex(at,0,delta,true);
  if(delta>0){
   adjustSpans(at,0,0,1);
   seq.splice(at,0,{id:at+start,notes:[]})
  }
  else{
   adjustSpans(at,0,seq[at].notes?.length||1,0);
   // The deleted bar may carry the return to the original meter after a local change.
   const next=seq[at+1],inherited=stats.states[at-1]?.meter??S().meter;
   if(next&&next.meter==null&&stats.states[at+1].meter!==inherited)next.meter=stats.states[at+1].meter;
   seq.splice(at,1)
  }
  seq.forEach((x,i)=>x.id=start+i);
  if(S().play){
    let pivot=at+start;
    if(delta<0)S().play=S().play.filter(n=>n!==pivot).map(n=>n>pivot?n-1:n);
    else{let a=S().play.flatMap(n=>n===pivot?[n,n+1]:[n>pivot?n+1:n]);if(!a.includes(pivot))a.push(pivot);S().play=a}
  }
  B=clamp(at,0,seq.length-1);I=0;tab='note'
 });showRef(null,true);toast('小节号已更新，请复核跳转、连线和循环范围。')
}
