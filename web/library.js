const icons={
pause:'M8 5v14M16 5v14',
in:'M12 4v12m-5-5 5 5 5-5M4 15v5h16v-5',out:'M12 16V4M7 9l5-5 5 5M4 15v5h16v-5',save:'M4 4h13l3 3v13H4zM8 4v6h8V4M8 20v-6h8v6',
clock:'M3 11a9 9 0 1 1 2 7M3 5v6h6m3-4v6l4 2',help:'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M9 9a3 3 0 1 1 4 3q-1 .5-1 2m0 3h.01',
left:'m15 5-7 7 7 7',right:'m9 5 7 7-7 7',plus:'M5 12h14M12 5v14',play:'M6 4v16l13-8Z',stop:'M5 5h14v14H5z',edit:'m5 15-1 5 5-1L21 7l-4-4ZM14 6l4 4',loop:'M20 9V7H4v5m13-8 3 3-3 3M4 15v2h16v-5M7 20l-3-3 3-3',undo:'M9 5 3 11l6 6M4 11h9q8 0 8 8',redo:'m15 5 6 6-6 6m5-6H11q-8 0-8 8',listen:'M4 9h4l5-5v16l-5-5H4ZM16 8q4 4 0 8m3-11q6 7 0 14',flag:'M5 21V4q4-2 7 0t7 0v10q-4 2-7 0t-7 0'
};
const icon=k=>'<svg viewBox="0 0 24 24" class="ic" aria-hidden="true"><path '+(['play','stop'].includes(k)?'fill="currentColor" ':'')+'d="'+icons[k]+'"/></svg>';
all('[data-icon]').forEach(b=>b.innerHTML=icon(b.dataset.icon)+b.innerHTML);
const button=(act,lab,cl='',v='',extra='')=>'<button class="'+cl+'" data-do="'+act+'" data-val="'+esc(v)+'" '+extra+'>'+lab+'</button>';
const field=(id,name,value='',type='text',attrs='')=>'<label class="field">'+esc(name)+'<input id="'+id+'" type="'+type+'" value="'+esc(value)+'" '+attrs+'></label>';
const options=(pairs,v)=>pairs.map(a=>{let [k,l]=Array.isArray(a)?a:[a,a];return '<option value="'+esc(k)+'" '+(String(k)===String(v)?'selected':'')+'>'+esc(l)+'</option>'}).join('');
const select=(id,name,pairs,v)=>'<label class="field">'+name+'<select id="'+id+'">'+options(pairs,v)+'</select></label>';
const ck=(id,lab,value)=>'<label class="choice"><input type="checkbox" id="'+id+'" '+(value?'checked':'')+'>'+lab+'</label>';
const val=id=>$(id).value.trim(), grid=(s,c='')=>'<div class="grid '+c+'">'+s+'</div>';
const notice=(s,t='')=>'<div class="notice '+t+'">'+s+'</div>';
let timer,okAction;
function toast(t){clearTimeout(timer);$('toast').textContent=t;$('toast').hidden=false;timer=setTimeout(()=>$('toast').hidden=true,3400)}
function problem(e){let t=e.message||String(e);console.warn(t);if($('dialog').open){$('me').hidden=false;$('me').textContent=t;$('me').scrollIntoView({block:'nearest'})}else toast(t)}
function modal(title,body,action,ok='确定',wide=false){
 $('mt').textContent=title;$('mb').innerHTML=body;$('me').hidden=true;$('dialog').className=wide?'wide':'';
 $('mf').innerHTML=button('close',action?'取消':'关闭')+(action?button('ok',esc(ok),'primary','','id="confirm"'):'');
 okAction=action;if(!$('dialog').open)$('dialog').showModal();$('dialog').scrollTop=0
}
function closeModal(){$('dialog').close();okAction=null}
function chooseFile(accept,fn){const f=$('file');f.value='';f.accept=accept;f.onchange=async()=>{if(f.files[0])try{await fn(f.files[0])}catch(e){problem(e)}};f.click()}
const project=(score,source=null,origin='手动录入',links={})=>({format:'jianpu-3',id:uid(),name:score.title,updated:now(),origin,state:{score:normalize(score),flags:{},review:{},links},initial:normalize(score),versions:[],source});
const table=new Map(),committed=new WeakMap(),unsaved=new Set();
let db=null,pending=Promise.resolve(),writes=0,failed=false,P=null,B=0,I=0,tab='note',undo=[],redo=[],stats,changes,rows,playing='',pnum=1;
const S=()=>P.state.score,bar=()=>S().bars[B],note=()=>bar().notes?.[I],addr=()=>B+':'+I;
const goodSource=s=>s&&['application/pdf','image/png','image/webp','image/jpeg'].includes(s.mime)&&typeof s.data==='string'&&/^[a-zA-Z0-9+/=]+$/.test(s.data);
function cleanLinks(input){
 const links=Object.fromEntries(Object.entries(input||{}).filter(([k,l])=>/^\d+$/.test(k)&&Number.isInteger(l?.page)&&l.page>0).map(([k,l])=>[k,{page:l.page,y:clamp(num(l.y),0,1),...(Array.isArray(l.box)&&l.box.length===4?{box:l.box.map(x=>clamp(num(x),0,1))}:{})}]));
 for(const [k,l] of Object.entries(links)){
   const boundaries=input[k].cuts;
   if(Array.isArray(boundaries)&&boundaries.length===2&&boundaries.every(edge=>Array.isArray(edge)&&edge.length&&edge.length<=20&&edge.every(a=>Array.isArray(a)&&a.length===2&&a.every(u=>Number.isFinite(u)&&u>=0&&u<=1))))l.cuts=clone(boundaries);
   const heads=input[k].heads;
   if(Array.isArray(heads)&&heads.length<=160)l.heads=heads.map(a=>Array.isArray(a)&&a.length===4?a.map(x=>clamp(num(x),0,1)):null)
 }
 return links
}
function cleanState(st){
 const score=normalize(st.score);
 const flags=Object.fromEntries(Object.entries(st.flags||{}).filter(([k])=>/^\d+:\d+$/.test(k)).map(([k,t])=>[k,text(t,500)]));
 const links=cleanLinks(st.links);
 const review={};for(const k of ['read','why','scope','gb','heard','render','url','blind','secondReader','firstReader','webscope','answer','readbackNote','accept'])if(typeof st.review?.[k]==='string')review[k]=text(st.review[k],5000);
 for(const k of ['second','user','web','readback'])if(st.review?.[k])review[k]=normalize(st.review[k]);
 const mapping=Array.isArray(st.mapping)&&st.mapping.length===score.bars.length?st.mapping.map((m,b)=>Number.isInteger(m?.b)&&m.b>=0?{b:m.b,notes:(score.bars[b].notes||[]).map((_,i)=>Number.isInteger(m.notes?.[i])&&m.notes[i]>=0?m.notes[i]:null)}:null):null;
 const ignored=Object.fromEntries(Object.entries(st.ignored||{}).filter(([k,v])=>/^\d+$/.test(k)&&+k<score.bars.length&&typeof v==='string'));
 return {score,flags,review,links,...(mapping?{mapping}:{}),...(Object.keys(ignored).length?{ignored}:{})}
}
// Provenance belongs to the project. Hiding the newly engraved staff
// or replacing an attachment never changes the original conversion.
const conversionLabels=Object.freeze({
 'staff-to-jianpu':'五线谱 → 简谱',
 'jianpu-to-staff':'简谱 → 五线谱',
 'manual':'手动新建',
 'staff-only':'五线谱待录入',
 'unknown':'来源待确认'
});
const directionOptions=Object.entries(conversionLabels);
$('directionFilter').innerHTML=options([['all','全部方向'],...directionOptions],'all');
function projectDirection(p){
 if(typeof p.conversion==='string'&&Object.hasOwn(conversionLabels,p.conversion))return p.conversion;
 // Older projects have no explicit field. Only use the reader's own
 // provenance, never filenames, titles, or the generatedStaff view switch.
 const o=typeof p.origin==='string'?p.origin:'';
 if(p.numericSource===true||/^(数字简谱导入|简谱识谱草稿|已从工坊 PDF 读取|PDF 与本机已收录)/.test(o))return 'jianpu-to-staff';
 if(o==='手动录入')return 'manual';
 if(o.startsWith('五线谱原件 · 等待录入'))return 'staff-only';
 if(/^(MusicXML 单声部转写|识谱草稿|内置练习谱|已保存的校订记录|已保存的双簧管转写记录)/.test(o))return 'staff-to-jianpu';
 if(p.source&&(o==='Skill 转写'||Object.values(p.state?.links||{}).some(l=>l?.box?.length===4)))return 'staff-to-jianpu';
 return 'unknown'
}
function listedDirection(p){
 const dir=projectDirection(p);
 return dir==='staff-only'&&p.state.score.bars.some(b=>b.rest||b.notes?.length)?'staff-to-jianpu':dir
}
// The reference follows the original import, independent of a corrected
// library label or the old staff preview switch.
function fixedNumbers(p=P){
 return !!p&&(p.numberReference??(p.numericSource===true||projectDirection(p)==='jianpu-to-staff'))
}
function directionTag(dir){
 return '<span class="direction" data-direction="'+dir+'">'+conversionLabels[dir]+'</span>'
}
const trialStaff='staff-to-jianpu',trialNumbers='jianpu-to-staff';
const numberSource={name:'合奏练习-简谱.pdf',mime:'application/pdf',data:$('numberExample').textContent};
function savedTrial(dir){
 const data=dir===trialNumbers?numberSource.data:example.source.data;
 return [...table.values()].filter(p=>p.trial===dir&&listedDirection(p)===dir&&p.source?.data===data)
   .sort((a,b)=>b.updated-a.updated)[0]
}
async function makeTrial(dir){
 // Use the same embedded-score reader as a normal numbered PDF import.
 const reverse=dir===trialNumbers;
 const sample=reverse?await recoverNumbers(numberSource):example;
 check(sample,'练习谱未能打开，请重新解压工坊。');
 const p=cleanProject(sample);
 p.trial=p.conversion=dir;
 if(reverse){p.numericSource=true;p.generatedStaff=true}
 await write(p);
 return p
}
function trialDialog(){
 const item=(dir,title,desc)=>{
  const saved=savedTrial(dir);
  return button('trial','<span class="trialText"><span class="trialTitle">'+directionTag(dir)+
    '<b>'+esc(saved?.name||title)+'</b></span><span class="muted">'+desc+'</span></span>'+
    '<span class="trialLink">'+(saved?'打开':'试用')+icon('right')+'</span>','trialChoice',dir)
 };
 modal('试用练习谱',item(trialStaff,example.name,'对照五线谱原件，试听并修改简谱。')+
   item(trialNumbers,'合奏练习','修改上方五线谱，下方简谱保持原样。')+
   '<p class="muted trialHint">'+(db&&!failed?'两首练习谱分别自动保存，下次可接着改。':'自动保存不可用，请导出单曲工程保留修改。')+'</p>');
 $('dialog').classList.add('trials')
}
async function openTrial(dir,el){
 if(![trialStaff,trialNumbers].includes(dir))return;
 const buttons=all('.trialChoice',$('mb'));
 buttons.forEach(b=>b.disabled=true);
 try{
  const p=savedTrial(dir)||await makeTrial(dir);
  if(!$('dialog').open||!el.isConnected)return;
  // Only the trial shortcut restores the comparison view.
  if(Boolean(p.generatedStaff)!==(dir===trialNumbers)){
   p.generatedStaff=dir===trialNumbers;await write(p)
  }
  if(!$('dialog').open||!el.isConnected)return;
  if(!inDirection(p))$('directionFilter').value='all';
  $('search').value='';
  closeModal();openEditor(p)
 }finally{buttons.forEach(b=>b.disabled=false)}
}
function changeDirection(id){
 const p=table.get(id),before=listedDirection(p);
 const choices=directionOptions.filter(([k])=>k!=='staff-only'||before===k);
 modal('修改转换方向标记','<h3>'+esc(p.name)+'</h3>'+select('projectDirection','转换方向',choices,before)+
  notice('只修改曲库标记，不会重新转谱或改动音符、附件和历史版本。'),async()=>{
    const next=val('projectDirection');
    check(Object.hasOwn(conversionLabels,next),'请选择转换方向');
    if(next!==before){
      p.numberReference=fixedNumbers(p);
      p.conversion=next;
      await write(p);
      if(!inDirection(p))$('directionFilter').value='all'
    }
    library();closeModal()
  },'保存标记')
}
function inDirection(p){
 const filter=$('directionFilter').value;
 return filter==='all'||listedDirection(p)===filter
}
function cleanProject(obj){
 check(obj?.format==='jianpu-3'&&obj.state?.score,'请选择 3.0 工程文件');
 if(obj.source)check(goodSource(obj.source),'原谱附件类型不支持');
 const state=cleanState(obj.state),p=project(state.score,obj.source||null,text(obj.origin,1500));p.state=state;
 if(Number.isInteger(obj.cursor?.b)&&Number.isInteger(obj.cursor.i))p.cursor={b:obj.cursor.b,i:obj.cursor.i};
 p.initial=normalize(obj.initial||state.score);
 if(obj.initialLinks)p.initialLinks=cleanLinks(obj.initialLinks);
 p.versions=(obj.versions||[]).map(v=>({
  label:text(v.label),time:num(v.time,now()),state:cleanState(v.state),
  ...(v.priorSource===true?{priorSource:true}:{})
 }));
 p.updated=now();
 p.conversion=projectDirection(obj);
 if(typeof obj.numberReference==='boolean')p.numberReference=obj.numberReference;
 // Imported copies, restored backups and shares never take over a local trial.
 if(obj.origin===example.origin||obj.trial)p.trial=false;
 if(obj.generatedStaff===true)p.generatedStaff=true;
 if(obj.numericSource===true&&obj.source)p.numericSource=true;
 if(obj.source)p.source={name:text(obj.source.name),mime:obj.source.mime,data:obj.source.data};
 return p
}
function request(r){return new Promise((ok,no)=>{r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)})}
function errorStorage(e,owner){
 failed=true;
 const title=owner?'《'+owner.name+'》':'';
 const message=title+'未能写入本机曲库。请立即导出工程或备份曲库。'+(e?.message||'');
 $('storewarn').textContent=message;$('storewarn').hidden=false;
 if(!owner||owner===P)$('saved').textContent='未保存，请备份';
 toast(message)
}
let freshLibrary=true;
async function openDB(){
 if(!window.indexedDB)throw Error('浏览器不支持 IndexedDB');
 freshLibrary=false;
 const r=indexedDB.open('rehearsal-jianpu-3',1);r.onupgradeneeded=()=>{freshLibrary=true;r.result.createObjectStore('scores',{keyPath:'id'});r.result.createObjectStore('imports')};
 db=await request(r);
 const allP=await request(db.transaction('scores').objectStore('scores').getAll());
 // Infer missing metadata in memory. Opening the library must not reorder
 // songs, touch timestamps, or write to an existing browser database.
 for(const p of allP){
  p.conversion=projectDirection(p);
  // Prior versions only shipped the staff example. Match its origin and
  // actual attachment, never an unrelated piece with the same name.
  if(p.trial===undefined&&p.origin===example.origin&&p.source?.data===example.source.data&&p.name===example.name&&p.conversion===trialStaff)p.trial=trialStaff;
  table.set(p.id,p)
 }
}
function txDone(t){return new Promise((ok,no)=>{t.oncomplete=ok;t.onabort=()=>no(t.error||Error('未写入'));t.onerror=()=>no(t.error||Error('写入失败'))})}
function write(p=P){
 if(p===P)p.cursor={b:B,i:I};p.name=p.state.score.title;p.updated=now();if(!committed.has(p))committed.set(p,p.stamp);p.stamp=uid();table.set(p.id,p);
 if(!db){unsaved.add(p.id);errorStorage(null,p);return Promise.resolve(false)}
 const value=clone(p);writes++;if(P===p)$('saved').textContent='保存中…';
 pending=pending.then(async()=>{
   const tr=db.transaction('scores','readwrite'),done=txDone(tr),st=tr.objectStore('scores'),get=st.get(value.id);let conflict=false;
   get.onsuccess=()=>{if(get.result?.stamp!==committed.get(p)){conflict=true;tr.abort()}else st.put(value)};
   try{await done}catch(e){if(conflict)throw Error('另一窗口已修改此曲。请备份当前版本，刷新后再导入副本。');throw e}
   committed.set(p,value.stamp);unsaved.delete(p.id);
   if(!unsaved.size){failed=false;$('storewarn').hidden=true}
   if(P===p&&p.stamp===value.stamp)$('saved').textContent='已自动保存';return true
 }).catch(e=>{unsaved.add(p.id);errorStorage(e,p);return false}).finally(()=>{writes--});
 return pending
}
function saveVersion(label){
 P.versions.push({time:now(),label:text(label)||'版本 '+(P.versions.length+1),state:clone(P.state)});return write()
}
async function add(obj,open=true){let p=cleanProject(obj);await write(p);if(!inDirection(p))$('directionFilter').value='all';
 if(open||!p.name.toLowerCase().includes(val('search').toLowerCase()))$('search').value='';
 if(open)openEditor(p);else library();return p}
function library(){
 let q=val('search').toLowerCase(),list=[...table.values()].filter(p=>{
  if(!inDirection(p))return false;
  const label=conversionLabels[listedDirection(p)];
  return (p.name+' '+p.state.score.part+' '+label+' '+label.replace(' → ','转')).toLowerCase().includes(q)
 });
 list.sort((a,b)=>$('sort').value==='name'?a.name.localeCompare(b.name,'zh-CN'):b.updated-a.updated);
 $('total').textContent=(list.length===table.size?list.length:list.length+' / '+table.size)+' 首';$('songs').innerHTML=list.map(p=>{
  let s=p.state.score,n=Object.keys(p.state.flags).length,m=audit(s,p.state.ignored).byBar.size;
  const dir=listedDirection(p),cover=dir==='staff-to-jianpu'?2:dir==='jianpu-to-staff'?0:1;
  return '<div class="song"><div class="cover c'+cover+'" aria-hidden="true">'+(cover===2?'♬':'♪')+'</div><div class="songTitle"><button class="name" title="'+esc(p.name)+'" data-do="open" data-val="'+p.id+'">'+esc(p.name)+'</button><div class="muted truncate">'+esc(s.part)+' · '+s.bars.length+' 小节'+(p.source?' · 含原谱':'')+'</div></div>'+directionTag(dir)+'<div class="info"><span class="tag '+(m||n?'warm':'')+'">'+(m?m+' 个小节需核对':n?n+' 处疑问':p.versions.length+' 个历史版本')+'</span></div><div class="date"><small>上次编辑<br>'+fmt(p.updated)+'</small></div><div class="actions">'+button('open','继续编辑','open',p.id)+button('more','•••','ghost',p.id,'aria-label="曲目管理"')+'</div></div>'
 }).join('')||'<div class="empty">'+(q||$('directionFilter').value!=='all'?'没有符合条件的曲目。 '+button('clearFilters','显示全部','ghost'):'从上方导入五线谱或简谱，也可以点「试用练习谱」选择转换方向。')+'</div>';
}
function remember(){
 if(!P)return;
 P.cursor={b:B,i:I};
 try{localStorage.setItem('jianpu-position-'+P.id,j(P.cursor))}catch{}
}
function position(p){
 try{return JSON.parse(localStorage.getItem('jianpu-position-'+p.id))||p.cursor||{}}catch{return p.cursor||{}}
}
function home(){remember();stop();refSeq++;view=null;P=null;pdfCache=null;$('desk').hidden=true;$('pieceDirection').replaceChildren();$('home').hidden=false;$('music').replaceChildren();$('printArea').replaceChildren();$('originalPage').width=1;document.title='简谱工坊 · 我的曲库';library();window.scrollTo(0,0)}
function more(id){
 let p=table.get(id);
 modal(p.name,'<div class="between directionRow">'+directionTag(listedDirection(p))+button('direction','修改标记','ghost',id)+'</div>'+grid(button('rename','重命名','',id)+button('duplicate','另存副本','',id)+button('onebackup','备份此曲','',id)+button('delete','移出曲库','danger',id))+notice('上次编辑 '+fmt(p.updated)+'。副本和备份均包含原谱、当前改动及保存过的版本。'))
}
async function remove(id){
 let p=table.get(id);
 modal('移出曲库', '<p>将移出《'+esc(p.name)+'》及它的全部历史版本。确认后先下载工程备份。</p>',async()=>{
  download(p.name+'.jianpu.json',j(p));await pending;
  if(db){let t=db.transaction('scores','readwrite'),s=t.objectStore('scores'),r=s.get(id);r.onsuccess=()=>{if(r.result?.stamp===p.stamp)s.delete(id);else t.abort()};await txDone(t)}
  table.delete(id);try{localStorage.removeItem('jianpu-position-'+id)}catch{}library();closeModal()
 },'备份并移出')
}
function historyModal(){
 const versions=P.versions.map((v,k)=>{
  const warning=v.priorSource===true?'<small>附件已更换，恢复后需重新定位与复核</small>':'';
  return '<div class="entry between"><div><b>'+esc(v.label)+'</b><small>'+fmt(v.time)+' · '+esc(v.state.score.title)+' · '+v.state.score.bars.length+' 小节</small>'+warning+'</div>'+button('recover','恢复','',k)+'</div>'
 }).reverse().join('');
 modal('历史版本',notice('当前修改自动保存。点击“保存版本”可固定一个时间点。恢复前会先保存当前版本。')+versions+'<div class="entry between"><div>最初导入的简谱<small>'+esc(P.initial.title)+'</small></div>'+button('recover','恢复','',-1)+'</div>')
}
async function boot(){
 try{await openDB()}catch(e){db=null;errorStorage(e)}
 let first=null;
 try{
 if(seed.projects?.length){
   const found=db?await request(db.transaction('imports').objectStore('imports').get(seed.token)):null;
   // Reopening a single-song share explicitly requests its embedded score.
   // A library launch must still respect removals from its starter collection.
   const reopenShare=seed.open===true&&seed.projects.length===1&&!table.has(found?.[0]);
   if(!found||reopenShare){let ids=[];for(const obj of seed.projects){let p=await add(obj,false);ids.push(p.id);if(!first)first=p}
    if(db&&!failed){let t=db.transaction('imports','readwrite');t.objectStore('imports').put(ids,seed.token);await txDone(t)}
   }else first=table.get(found[0])
 }
 if(!table.size&&!seed.projects?.length&&(freshLibrary||!db)){
  await makeTrial(trialNumbers);await makeTrial(trialStaff)
 }
 }catch(e){problem(e)}
 $('waiting').hidden=true;if(first&&seed.open)openEditor(first);else home();
 if(navigator.storage?.estimate)navigator.storage.estimate().then(a=>{if(a.usage)$('usage').textContent=' 本机存储约 '+(a.usage/1048576).toFixed(1)+' MB。'}).catch(()=>{})
}
window.addEventListener('beforeunload',e=>{if(writes||failed){e.preventDefault();e.returnValue=true}});
