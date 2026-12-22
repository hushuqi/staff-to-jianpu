// A first conversion takes a snapshot of the actual input. A returning
// staff project already has a reference, which must survive a round-trip.
function prepareStaffImport(p){
 if(!fixedNumbers(p)){
  const current=p.state,old=p.initial;
  if(old&&j(old)!==j(current.score)){
   p.versions.unshift({time:now(),label:'转为五线谱前的历史初稿',state:{score:clone(old),flags:{},review:{},links:{}}})
  }
  // An earlier project may have inserted or deleted notes before this
  // import. Rebase its historical positions on this new reference.
  if(current.mapping){
   const index=new Map();
   current.mapping.forEach((m,b)=>{
    if(!m)return;
    if(!index.has(m.b))index.set(m.b,[]);
    index.get(m.b).push({b,notes:m.notes})
   });
   for(const {state} of p.versions){
    state.mapping=state.score.bars.map((bar,b)=>{
     const m=state.mapping?state.mapping[b]:{b,notes:(bar.notes||[]).map((_,i)=>i)};
     if(!m)return null;
     const options=index.get(m.b);
     const ref=options?.find(a=>m.notes.some(i=>i!=null&&a.notes.includes(i)))||options?.[0];
     if(!ref)return null;
     return {b:ref.b,notes:m.notes.map(i=>i!=null&&ref.notes.includes(i)?ref.notes.indexOf(i):null)}
    })
   }
  }
  p.initial=clone(current.score);
  delete p.initialLinks;
  delete current.mapping
 }
 p.numberReference=true;p.conversion='jianpu-to-staff';p.generatedStaff=true;
 return p
}
// A newly imported part is always an independent library entry.
async function recoverNumbers(source){
 if(source.mime!=='application/pdf')return null;
 const bytes=decode64(source.data);
 const data=new TextDecoder('latin1').decode(bytes).match(/\/Type \/Catalog \/Pages \d+ 0 R \/Jianpu3 \(([A-Za-z0-9+/=]+)\) >>/);
 if(data)return project(normalize(unpack(data[1])),source,'已从工坊 PDF 读取导出时的简谱数据');
 if(seed.editions?.length&&crypto.subtle){
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join('');
  const found=seed.editions.find(e=>e.digest===hash),ref=found&&seed.projects[found.index];
  if(ref)return project(ref.initial,source,'PDF 与本机已收录的文件完全相同，使用对应的校订记录')
 }
 return null
}
async function readNumberPages(source,settings,progress){
 const doc=await getDoc(source),bars=[],links={},warnings=new Set();
 let current=settings;
 try{
  for(let page=1;page<=doc.count;page++){
   progress('正在识别第 '+page+' / '+doc.count+' 页…');
   await new Promise(r=>setTimeout(r,15));
   const canvas=await doc.page(page,2015);
   let result;
   try{result=scanNumbers(canvas,current)}finally{canvas.width=1}
   if(!result.bars.length)warnings.add('第 '+page+' 页没有读到音符，已跳过，请补录。');
   for(const bar of result.bars){links[bars.length]={page,y:0};bars.push(bar)}
   for(const t of result.warnings)warnings.add(t.includes('本页')?'第 '+page+' 页，'+t:t);
   if(result.bars.length)current={...settings,...effective({...current,bars:result.bars}).at(-1)}
  }
 }finally{await doc.pdfDoc?.destroy()}
 check(bars.length,'没有读到单声部简谱。请裁出清晰的横排谱行重试，或改用“粘贴数字简谱”。');
 // Keep a possible pickup short and visible in the timing check until confirmed.
 const score=normalize({...settings,bars});
 const p=project(score,source,'简谱识谱草稿 · '+[...warnings].join(' '),links);
 p.numericSource=true;return p
}
function numberImport(){
 const presets={c:['C 调乐器',0,'C'],oboe:['双簧管',0,'C'],bb:['降 B 调单簧管一',-2,'Bb'],eb:['降 E 调中音萨克斯',-9,'Eb']};
 const initial={...defaultScore(),title:'未命名简谱',part:presets.c[0],transpose:0,label:'C'};
 const nameOf=x=>x.length>1?(x[1]==='b'?'♭':'♯')+x[0]:x;
 const fileTypes=acceptAll+',.txt';
 let chosen=null,reading=0,typed=false,busy=false,requestNo=0;
 const sample='1 2 3 4 | 5 - 5 0 | (6/ 5/) 4 3 2 | 1 - - - |';
 modal('导入简谱，生成五线谱',
  '<div class="numberTabs"><button id="numFileTab" aria-pressed="true">选择文件</button><button id="numTextTab" aria-pressed="false">粘贴数字简谱</button></div>'+
  '<div id="numFilePane"><label id="upload"><b>选择简谱文件，或拖到这里</b><small>简谱 PDF、图片、TXT、单曲网页、工程 JSON 或 MusicXML</small><input type="file" id="numFile" accept="'+fileTypes+'"></label>'+
  '<div id="numInfo" role="status"></div></div>'+
  '<div id="numTextPane" hidden><div class="between"><b>数字简谱</b><button class="ghost mini" id="numSample">填入示例</button></div>'+
  '<textarea id="numNotes" rows="3" spellcheck="false" aria-label="数字简谱" placeholder="'+sample+'"></textarea>'+
  '<small class="numGuide">1–7 表示音符，0 休止，| 分小节，- 延长一个四分音符。音后加 / 减半，. 附点，&#39; 高八度，, 低八度。音前用 #、b 或 ♮，圆括号标连奏。</small></div>'+
  '<div id="numSetup"><details id="numPreview" hidden><summary>查看原谱页首，核对调号、拍号与署名</summary><div id="numPageTop"></div></details>'+field('ftitle','曲名',initial.title,'text','maxlength="100"')+
  grid(select('numPart','乐器',[['c','C 调乐器（实音）'],['oboe','双簧管'],['bb','降 B 调单簧管'],['eb','降 E 调中音萨克斯'],['other','自定义移调']],'c')+
  select('flabel','简谱调名（实音）',staffKeys.map(k=>[k,'1 = '+nameOf(k)]),'C'))+
  grid(field('fmeter','起始拍号','4/4')+select('fsig','五线谱调号',sigOptions(),0))+
  '<div id="pitchHint" class="numGuide"></div>'+
  '<details class="numMore" id="numMore"><summary>署名、速度与记谱设置</summary>'+
  field('fpart','乐器与声部',initial.part)+
  '<label class="field">原谱署名（作曲、作词、编配等）<textarea rows="1" id="fcredit" placeholder="按原谱填写，未署名可留空"></textarea></label>'+
  grid(field('fanchor','中音 1 记谱音','C4')+field('fshift','移调半音数',0,'number'))+
  grid(select('fbeat','速度单位',unitOptions,'q')+field('fbpm','每分钟拍数',80,'number'))+'</details></div>'+
  '<div id="numStructured" hidden></div>'+
  '<small class="numGuide">仅支持高音谱号单声部。保存为新曲目，不覆盖同名曲。</small>',
  async()=>{
   check(!reading,'请等文件读取完成');check(typed||chosen,'请选择简谱文件，或点击“粘贴数字简谱”。');
   const confirm=$('confirm'),alive=()=>$('dialog').open&&confirm===$('confirm');
   const progress=t=>{check(alive(),'已取消导入');confirm.textContent=t};
   busy=true;
   try{
    let p;
    if(!typed&&chosen?.record&&!$('scanAgain')?.checked)p=chosen.record;
    else {
     const s=getSettings(initial);
     if(typed||chosen.txt!=null){
      const parsed=parseNumberText(typed?val('numNotes'):chosen.txt,s);
      p=project({...s,bars:parsed.bars},null,'数字简谱导入'+(parsed.warnings.length?' · '+parsed.warnings.join(' '):''))
     }else p=await readNumberPages(chosen.source,s,progress)
    }
    if(!alive())return;
    prepareStaffImport(p);progress('正在生成五线谱…');
    const added=await add(p);if(alive())closeModal();
    if(!unsaved.has(added.id))toast(p.origin.includes('简谱识谱草稿')?'下方是识谱初稿，请打开简谱原件核对。':'已另存到曲库。点上方五线谱修改，下方简谱只读。')
   }finally{busy=false}
  },'生成五线谱');
 const owner=$('numFile'),alive=()=>$('dialog').open&&owner===$('numFile');
 function basis(){
  try{
   const a=val('fanchor'),m=pinfo(a).midi+(+val('fshift')),st={...pinfo(a),signature:+val('fsig')};
   const levels=Array.from({length:7},(_,i)=>{const alt=defAlt(st,i+1);return alt?(signs[alt+2]||'?')+(i+1):''}).filter(Boolean);
   $('pitchHint').textContent='中音 1 写作 '+spelled(a)+'，听作 '+tone(m)+(levels.length?'。默认变音 '+levels.join('、'):'。') 
  }catch{$('pitchHint').textContent='请用 C4、Bb3 这样的音名。'}
 }
 function adjust(){
  const label=val('flabel'),value=mod(pinfo(label+'4').midi-Number(val('fshift')),12);
  let key=val('fshift')==='0'?label:['C','Db','D','Eb','E','F','F#','G','Ab','A','Bb','B'][value];
  $('fanchor').value=key+'4';$('fsig').value=staffKeys.indexOf(key)-7;basis()
 }
 function heading(txt){
  const {key:h,changes,meter}=numberTextHeading(txt);
  if(h){
   const key=h[2]+(h[1]||h[3]);
   if(staffKeys.includes(key)){$('flabel').value=key;adjust()}
   if(changes){
    const named=[...changes.matchAll(/(bb|##|b|#)([1-7])/g)].map(m=>m[1]+m[2]).sort();
    for(let signature=-7;signature<=7;signature++){
     const st={...pinfo(val('fanchor')),signature};
     const active=[];
     for(let d=1;d<=7;d++){const a=defAlt(st,d);if(a)active.push(altName(a)+d)}
     if(j(named)===j(active.sort())){$('fsig').value=signature;break}
    }
   }
  }
  if(meterRE.test(meter))$('fmeter').value=meter;
  basis()
 }
 function display(){
  $('numFilePane').hidden=typed;$('numTextPane').hidden=!typed;
  $('numFileTab').setAttribute('aria-pressed',String(!typed));$('numTextTab').setAttribute('aria-pressed',String(typed));
  $('numPreview').hidden=typed||!chosen?.source;
  const direct=!typed&&chosen?.record&&!$('scanAgain')?.checked;
  $('numSetup').hidden=!!direct;$('numStructured').hidden=!direct;
  $('confirm').disabled=!!reading||busy;
  if(typed)heading(val('numNotes'));else if(chosen?.txt)heading(chosen.txt)
 }
 $('numPart').onchange=()=>{
  const a=presets[val('numPart')];
  if(!a){$('numMore').open=true;$('fpart').focus();return}
  $('fpart').value=a[0];$('fshift').value=a[1];$('flabel').value=a[2];adjust();
  if(typed||chosen?.txt)heading(typed?val('numNotes'):chosen.txt)
 };
 $('flabel').onchange=adjust;$('fsig').onchange=$('fanchor').oninput=$('fshift').oninput=basis;
 $('numFileTab').onclick=()=>{if(busy)return;typed=false;$('me').hidden=true;display()};
 $('numTextTab').onclick=()=>{if(busy)return;typed=true;$('me').hidden=true;display();$('numNotes').focus()};
 $('numNotes').oninput=()=>{heading(val('numNotes'));$('numSample').disabled=!!val('numNotes')};
 $('numSample').onclick=()=>{if(!val('numNotes')){$('numNotes').value=sample;heading(sample);$('numSample').disabled=true}$('numNotes').focus()};
 $('numPreview').ontoggle=async()=>{
  const area=$('numPageTop'),src=chosen?.source;if(!$('numPreview').open||!src||area.firstChild)return;
  area.textContent='正在显示原谱页首…';let doc;
  try{
   doc=await getDoc(src);const page=await doc.page(1,1450);
   if(!area.isConnected||src!==chosen?.source)return;
   const top=document.createElement('canvas');top.width=page.width;top.height=Math.min(page.height,Math.max(.32*page.height,.43*page.width));
   top.getContext('2d').drawImage(page,0,0);area.replaceChildren(top);page.width=1
  }catch{if(src===chosen?.source)area.textContent='暂时无法显示页首，请对照文件填写。'}
  finally{await doc?.pdfDoc?.destroy().catch(()=>{})}
 };
 async function loadNumberFile(file){
  if(!file||busy)return;
  const seq=++requestNo;reading=seq;chosen=null;$('numPreview').open=false;$('numPageTop').replaceChildren();$('numStructured').replaceChildren();$('me').hidden=true;
  $('numInfo').textContent='正在读取…';display();
  try{
   const ext=kind(file),data={};let credits='';
   if(ext==='txt'){check(file.size<=4000000,'简谱文本太长，请分段导入');data.txt=await file.text()}
   else if(acceptSrc.split(',').includes('.'+ext)){
    data.source=await sourceFrom(file);
    data.record=await recoverNumbers(data.source);
    if(data.record)data.record.numericSource=true;
    else credits=await pdfCredits(data.source)
   }else{
    data.record=await loadData(file);check(data.record.state,'请选择单曲工程。完整曲库请在首页恢复备份。')
   }
   if(!alive()||seq!==requestNo)return;
   chosen=data;$('ftitle').value=file.name.replace(/(\.jianpu)?\.[^.]+$/i,'')||initial.title;
   $('fcredit').value=credits;if(credits)$('numMore').open=true;
   if(data.record){
    const s=data.record.state.score;
    $('numInfo').innerHTML=notice(data.source?esc(data.record.origin)+'。':'已读取单曲工程，沿用文件中的音高、调号和移调设置。')+
      (data.source?ck('scanAgain','改用图片识别，重新试读谱面',false):'');
    if($('scanAgain'))$('scanAgain').onchange=()=>{
      if($('scanAgain').checked){
       $('fbeat').innerHTML=options(beatChoices(s.beat),s.beat);
       for(const [id,field] of Object.entries({ftitle:'title',fpart:'part',fanchor:'anchor',fshift:'transpose',flabel:'label',fsig:'signature',fmeter:'meter',fcredit:'credit',fbeat:'beat',fbpm:'bpm'}))$(id).value=s[field]??'';
       $('numPart').value=Object.keys(presets).find(k=>presets[k][1]===s.transpose)||'other';basis()
      }
      display()
    };
    $('numStructured').innerHTML='<h3>'+esc(s.title)+'</h3><p>'+esc(s.part)+' · 1 = '+esc(nameOf(s.label))+' · '+esc(s.meter)+' · '+s.bars.length+' 小节</p><p class="muted">'+esc(s.credit||'')+'</p>'+notice('中音 1 写作 '+esc(spelled(s.anchor))+'，听作 '+tone(pinfo(s.anchor).midi+s.transpose)+'。生成后可点击曲名改名和修改署名。')
   }else if(data.source)$('numInfo').innerHTML=notice('将试读印刷简谱，生成待校对草稿。请先按谱头选好乐器、调号与拍号，生成后核对换调、八度点、时值及连线。','warn');
   else $('numInfo').textContent='已读取数字简谱文本。'
  }catch(e){if(alive()&&seq===requestNo){$('numInfo').textContent='';problem(e)}}
  finally{if(alive()&&seq===requestNo){reading=0;display()}}
 }
 owner.onchange=()=>loadNumberFile(owner.files[0]);
 $('upload').ondragover=e=>e.preventDefault();
 $('upload').ondrop=e=>{e.preventDefault();if(!busy){owner.files=e.dataTransfer.files;loadNumberFile(owner.files[0])}};
 display();basis()
}
