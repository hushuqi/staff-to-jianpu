// Display the same findings on the score, in the inspector and in the report.
// A measure total never identifies a specific note as being wrong.
const advice={
 '中音 1 的记谱音与实音不符':'核对乐器移调半音数，以及“中音 1 记谱音”和“1 的实音”。留意原谱是否已经移调。',
 '拍号与节拍单位不相容':'按当前速度单位，完整小节无法分成整数拍。请核对拍号和速度记号所用的音符。',
 '实际长度与拍号或整休冲突':'弱起或不完全小节不能长于完整小节。部分休止请用有时值的 0，整小节休止则清空弱起长度。',
 '连音组重叠':'上一组尚未结束。请只在每组的首音设置连音比例，并检查上一组的音符数。',
 '该连音组需单独处理':'工坊暂不支持组内的倚音或二分及以上时值。请核对连音范围，保留原谱写法交制谱人确认。',
 '连音组未写完':'本节剩余的音符和休止数量不足。检查是否漏项，或在组首的“更多奏法 / 连音组”里核对比例。',
 '休止不能使用该奏法或连线':'核对该处是否应为休止。若确为 0，请移除其连线、倚音或演奏记号。',
 '音高或反算超出范围':'请对照原谱查八度、升降号和乐器移调，确认选中的音可以按当前调号表示。',
 '音高反算异常':'请核对记谱音名、升降号、八度和中音 1 的设置。',
 '颤音辅助音须高于本音':'打开“更多奏法 / 连音组”，核对颤音的辅助音名和八度，确保它高于本音且可播放。',
 '延音需要连接同一音高':'核对下一个音的音高、八度和升降号。要连接不同音高，请确认原谱是否为连奏线。',
 '连奏跨度越界或经过休止':'检查连奏线终点。长度从当前音算起，不能越过休止或曲尾。',
 '颤音波线超出曲尾':'点起始音，打开“表情记号”，核对颤音波线覆盖几项。起始音和休止都计入。',
 '渐强或渐弱超出曲尾':'点起始音，打开“表情记号”，核对渐强或渐弱覆盖几项。起始音和休止都计入。',
 '倚音后缺少本小节主音':'检查本节是否漏了主音，或把普通音符误设成了倚音。',
 '有反复，请在曲目设置中填写演奏顺序':'检查反复起止和跳房子，在“曲目设置”中按实际演奏次序填写小节号。',
 '演奏顺序与小节号不符':'检查是否插删过小节。在“曲目设置”里更新演奏顺序，核对漏写和超出范围的小节号。',
 '反复跳转处延音未接续':'核对本节末音的延音线与实际跳转位置，再检查反复的演奏顺序。'
};
function durationLabel(d,rest=false){
 if(d==='g')return '倚音';
 const base=durationNames.find(x=>x[0]===d[0])[1].replace('音符','');
 return ['','附点','复附点','三重附点'][d.length-1]+base+(rest?'休止符':'音符')
}
function countText(b){
 const c=stats.counts[b],st=stats.states[b];
 return st.meter+' · '+durationLabel(st.beat)+'为 1 拍'+(S().bars[b].actual?' · 不完全小节':'')+'。按当前设置应有 '+beatText(c.want)+' 拍，已记 '+beatText(c.got)+' 拍。'
}
function timeParts(b){
 const m=S().bars[b],c=stats.counts[b];
 if(m.rest)return ['整小节休止，共 '+beatText(c.got)+' 拍'];
 if(!m.notes.length)return ['没有录入音符或休止符'];
 const parts=new Map();let left=0,ratio='';
 m.notes.forEach((n,i)=>{
   if(n.tuplet){left=n.tuplet[0];ratio=n.tuplet.join('∶')}
   const label=durationLabel(n.d,n.p==='R')+(left?'（'+ratio+'）':'');
   if(left)left--;
   const part=parts.get(label)||{n:0,total:0};
   part.n++;part.total+=c.lengths[i];parts.set(label,part)
 });
 return [...parts].map(([label,v])=>label+' × '+v.n+'，共 '+beatText(v.total)+' 拍')
}
// A verified edition can use different numbering and expand multimeasure rests.
// Only compare the same original file and a unique, closely matching bar box.
function verifiedSource(p){
 if(!p.source)return null;
 const q=seed.projects.find(x=>x.origin?.startsWith('已保存的校订记录')&&x.source?.data===p.source.data);
 if(!q)return null;
 try{
  const score=normalize(q.initial);
  return {score,states:effective(score),boxes:Object.entries(q.state.links).filter(([k,l])=>score.bars[k]&&boxValid(l)&&l.box.every(Number.isFinite))}
 }catch{return null}
}
function referenceTip(b){
 const ref=view?.verified,link=P.state.links[b];
 if(!ref||!P.origin.includes('识谱草稿')||!boxValid(link)||ref.score.transpose!==S().transpose||ref.score.part!==S().part)return '';
 const [x,y,w,h]=link.box;
 const matches=ref.boxes.filter(([,l])=>{
  if(l.page!==link.page)return false;
  const [a,t,u,v]=l.box;
  return Math.abs(a-x)+Math.abs(a+u-x-w)<Math.min(w,u)*.09&&Math.abs(t+v/2-y-h/2)<Math.min(h,v)*.18
 });
 if(matches.length>1){
   const bars=matches.map(([i])=>ref.score.bars[i]);
   const empty=bars.every((m,i)=>m.id===bars[0].id+i&&(m.rest||m.notes?.length===1&&m.notes[0].p==='R'&&Math.abs(dur(m.notes[0].d)-4*frac(ref.states[+matches[i][0]].meter))<1e-6));
   if(empty&&!S().bars[b].notes?.length&&!S().bars[b].rest)return '原谱这格为连续休止。校订版第 '+bars[0].id+' 至 '+bars.at(-1).id+' 小节共休止 '+bars.length+' 小节，草稿只保留了一格空白。'
 }
 if(!matches.length){
   const covered=ref.boxes.filter(([,l])=>{
     const [a,t,u,v]=l.box;
     return l.page===link.page&&Math.abs(t+v/2-y-h/2)<Math.min(h,v)*.18&&a>=x-w*.04&&a+u<=x+w*1.04
   });
   if(covered.length===2&&+covered[1][0]===+covered[0][0]+1){
     const [m,n]=covered.map(([k])=>ref.score.bars[k]),seq=[...(m.notes||[]),...(n.notes||[])],current=S().bars[b].notes||[];
     if(seq.length&&seq.length===current.length&&seq.every((a,i)=>a.p===current[i].p&&a.d===current[i].d))return '这格合并了校订版第 '+m.id+' 和第 '+n.id+' 小节。请在第 '+(m.notes.length+1)+' 项前拆分，再核对拍号。'
   }
 }
 if(matches.length!==1)return '';
 const k=+matches[0][0],m=ref.score.bars[k],st=ref.states[k],cur=stats.states[b],bar=S().bars[b];
 const orig=m.notes||[],now=bar.notes||[],tips=[];
 if(m.actual&&frac(m.actual)!==frac(bar.actual||0)){
   tips.push((k===0?'弱起':'不完全小节')+'长度为 '+beatText(frac(m.actual)/dur(st.beat))+' 拍'+(st.beat!==cur.beat?'（以'+durationLabel(st.beat)+'为 1 拍）':''))
 }
 if(st.meter!==cur.meter){
   const next=ref.states[k+1];
   tips.push('本节为 '+st.meter+(next&&next.meter!==st.meter?'，下一节为 '+next.meter:''))
 }
 if(m.rest&&!bar.rest)tips.push('整小节休止');
 if(orig.length===1&&!now.length)tips.push('只有一个'+durationLabel(orig[0].d,orig[0].p==='R'));
 else if(orig.length===now.length){
   const missing=orig.flatMap((n,i)=>n.tuplet&&j(n.tuplet)!==j(now[i].tuplet)?[i]:[]);
   if(missing.length&&missing.every(i=>j(orig[i].tuplet)==='[3,2]'))tips.push('第 '+missing.map(i=>i+1).join('、')+' 项是三连音的起点，请核对连音比例 3∶2');
   const i=orig.findIndex((n,i)=>n.d!==now[i].d);
   if(i>=0)tips.push('第 '+(i+1)+' 项为'+durationLabel(orig[i].d,orig[i].p==='R')+'，当前是'+durationLabel(now[i].d,now[i].p==='R'))
 }else if(orig.length===now.length+1){
   const i=orig.findIndex((n,i)=>n.p==='R'&&orig.every((a,k)=>k===i||(a.d===now[k-(k>i?1:0)].d&&a.p===now[k-(k>i?1:0)].p)));
   if(i>=0)tips.push('第 '+(i+1)+' 项为'+durationLabel(orig[i].d,true)+'，当前少了这一项')
 }
 return tips.length?'对照校订版第 '+m.id+' 小节，'+tips.join('，')+'。':''
}
function timingTip(b){
 const bar=S().bars[b],c=stats.counts[b],notes=bar.notes||[],ref=referenceTip(b);
 if(ref)return ref;
 if(!bar.rest&&!notes.length)return '“＋”代表空白，尚未录入音符或休止。'+(b===0?'先核对开头是否为弱起，再按实际长度录入。':'请对照原谱录入，确认整节都休止才选“整小节休止”。');
 if(bar.actual)return '本节按单独设置的长度计算。请核对“小节”里的弱起长度和实际音符、休止。';
 if(notes.some(n=>n.tuplet))return '检查每组连音的起点、比例和音符数，再核对附点与休止。';
 const diff=(c.want-c.got)*dur(stats.states[b].beat);
 if(diff<0){
   const units=notes.length/4;
   if(units>0&&Number.isInteger(units)&&notes.every((n,i)=>dur(n.d)===(i%4?1:2)*dur(notes[1].d))&&Math.abs(diff+units*dur(notes[1].d))<1e-6)
    return '请看原谱每组后三个音上方或下方是否有“3”。若为三连音，在各组这三个音的首音设置 3∶2。';
   return '请检查是否重复录入、时值过长，或把三连音当成了普通音符。再核对拍号和小节线。'
 }
 const index=notes.findIndex(n=>n.d.length===1&&Math.abs(dur(n.d)/2-diff)<1e-6);
 if(index>=0)return '请先看第 '+(index+1)+' 项的'+durationLabel(notes[index].d,notes[index].p==='R')+'是否漏了附点，再核对休止和拍号。';
 return '请检查拍号是否有变化、是否漏了休止符或附点，再核对时值和小节线。不要直接按差额补音。'
}
function editHint(b){
 const m=S().bars[b],tip=timingTip(b);
 if(tip.includes('连续休止'))return '在“小节”里点“连续休止”，填写原谱横线上方的数字。后面的小节会顺延。';
 if(tip.includes('前拆分'))return '选中后一节的首音，点“从此音分节”。需要变拍时，点对应的小节号修改拍号，只影响选中的小节。';
 if(!m.rest&&!m.notes?.length)return '点“＋”录入音符或按 0 录入休止。若为弱起，在“小节”中填写实际长度（按四分音符计），再点“应用小节设置”。';
 if(tip.includes('三连音')&&tip.includes('3∶2'))return '逐组点选第一个音，点“三连音”设为 3:2。其他比例可在“更多奏法 / 连音组”里填写。';
 if(tip.includes('本节为 '))return '在“小节”中改拍号，点“应用小节设置”。只改本小节，下一小节保留原拍号。'+(tip.includes('休止符')?'补休止时，选中相邻音符，点“前插音”或“后插音”，再点 0 并选时值。':'');
 if(tip.includes('附点')&&tip.includes('项'))return '对照原谱，点选可编辑行的对应音符，在“音符”中检查时值和“附点”。';
 return '点可编辑行的音符，在“音符”中修改时值。需要补休止时，插入一项后选 0。变拍或弱起请在“小节”中设置。'
}
function issueLabel(o){
 return (o.scope==='note'?'第 '+(o.i+1)+' 项 · ':o.scope==='score'?'全曲 · ':'')+(o.scope==='time'&&!S().bars[o.b].rest&&!S().bars[o.b].notes.length?'空小节 · ':'')+o.msg
}
const issueTip=o=>o.scope==='time'?timingTip(o.b):advice[o.msg]||'请对照原谱核对这一处记谱。';
const issueName=b=>'第 '+S().bars[b].id+' 小节';
const issueShort=b=>(stats.byBar.get(b)||stats.ignored.get(b)).map(issueLabel).join('、');
function dismissIssue(b){
 const list=stats.byBar.get(b);
 if(!list)return;
 changed(()=>{(P.state.ignored??={})[b]=issueKey(list,stats.states[b],stats.counts[b])})
}
function restoreIssue(b){
 if(!stats.ignored.has(b))return;
 const fromList=$('dialog').open;
 if(fromList)closeModal();
 changed(()=>{delete P.state.ignored[b]});
 if(fromList)openIssue(b)
}
function issueNav(b){
 const keys=[...stats.byBar.keys()],n=keys.length,index=keys.indexOf(b);
 if(!n||n===1&&index!==-1)return '';
 const prev=keys.findLast(k=>k<b)??keys[n-1],next=keys.find(k=>k>b)??keys[0];
 const go=(label,to,cls)=>button('issue',label,'ghost '+cls,to,'aria-label="'+(cls==='issuePrev'?'上一处':'下一处')+'，'+issueName(to)+'"');
 return '<div class="issueNav">'+go('‹ 上一处',prev,'issuePrev')+'<span>'+(index<0?'还有 '+n+' 处':(index+1)+' / '+n)+'</span>'+go('下一处 ›',next,'issueNext')+'</div>'
}
function markIssues(staff){
 const n=stats.byBar.size,hidden=stats.ignored.size;
 $('issueSummary').hidden=!n&&!hidden;
 $('issueSummary').classList.toggle('allIgnored',!n);
 $('issueCount').textContent=n?n+' 个小节需核对':hidden?'已忽略 '+hidden+' 个小节的提示':'';
 $('issueHint').textContent=!n?'':hidden?'已忽略 '+hidden+' 个小节':'点红色小节号看原因';
 if(!n)return;
 for(const el of all('[data-bar]',staff)){
  const b=+el.dataset.bar;if(!stats.byBar.has(b))continue;
  const label=el.querySelector('text'),desc=issueName(b)+' · '+issueShort(b)+'。'+countText(b)+'点小节号查看核对方法。';
  el.classList.add('hasIssue');el.setAttribute('aria-label',desc);el.setAttribute('aria-controls','panel');
  const title=document.createElementNS('http://www.w3.org/2000/svg','title');title.textContent=desc;el.prepend(title);
  label.setAttribute('fill','#b33226');label.textContent='! '+label.textContent
 }
}
function issueCard(b){
 if(stats.ignored.has(b))return '<section class="issueCard dismissed"><div class="between"><b>已忽略本节提示</b>'+button('restoreIssue','恢复提示','ghost',b)+'</div>'+issueNav(b)+'</section>';
 const list=stats.byBar.get(b);if(!list)return '';
 const time=list.find(o=>o.scope==='time'),other=list.filter(o=>o!==time);
 let s='<section class="issueCard" aria-label="本小节核对说明"><div class="between"><b>'+esc(time?issueLabel(time):'记谱需核对')+'</b>'+
 button('ignoreIssue',list.length===1?'忽略':'忽略本节 '+list.length+' 项','ghost',b,'title="隐藏本节当前提示，保留谱面"')+'</div>';
 if(time){
   s+='<p>'+esc(countText(b))+'</p><p>'+esc(issueTip(time))+'</p>';
   s+='<details><summary>'+(S().bars[b].notes?.length?'时值明细与修改方法':'查看修改方法')+'</summary>'+timeParts(b).map(t=>'<div>'+esc(t)+'</div>').join('')+'<p>'+esc(editHint(b))+'</p></details>'
 }
 for(const o of other)s+='<div class="subIssue"><b>'+esc(issueLabel(o))+'</b><p>'+esc(issueTip(o))+'</p></div>';
 return s+issueNav(b)+'</section>'
}
function issueHtml(){
 return [...stats.byBar].map(([b,items])=>button('issue','<span><b>'+issueName(b)+'</b>　'+esc(issueShort(b))+(items.some(x=>x.scope==='time')?'<small>'+esc(countText(b))+'</small>':'')+'</span>'+icon('right'),'issueLink',b)).join('')
}
function issueList(){
 stop();
 const n=stats.byBar.size,h=stats.ignored.size;
 const hidden=h?'<details class="dismissedList" '+(!n?'open':'')+'><summary>已忽略的 '+h+' 个小节</summary>'+
   [...stats.ignored.keys()].map(b=>'<div class="between"><span><b>'+issueName(b)+'</b>　'+esc(issueShort(b))+'</span>'+button('restoreIssue','恢复提示','mini',b,'aria-label="恢复'+issueName(b)+'的提示"')+'</div>').join('')+'</details>':'';
 modal(n?'需核对的 '+n+' 个小节':'已忽略的提示',hidden+(n?'<p class="issueIntro">共 '+stats.items.length+' 项提示。点一行查看原因和修改方法。</p>'+issueHtml():''))
}
function openIssue(b){
 const issues=stats.byBar.get(b);if(!issues)return;
 if($('dialog').open)closeModal();
 const o=issues.find(o=>o.scope==='note')||issues[0];
 const section=o.scope==='note'?'note':'bar';
 choose(b,o.i,false,section);toolsVisible(true,section);$('music').classList.add('showPoint');
 const target=$('music').querySelector('[data-bar="'+b+'"]');
 target?.focus({preventScroll:true});reveal(target)
}
function issueReport(){
 const lines=[];
 for(const [b,list] of stats.byBar){
  lines.push(issueName(b)+'　'+issueShort(b));
  if(list.some(o=>o.scope==='time'))lines.push('  '+countText(b),'  '+timeParts(b).join('，'));
  for(const o of list)lines.push('  '+(o.scope==='note'?'第 '+(o.i+1)+' 项　':'')+issueTip(o));
  if(list.some(o=>o.scope==='time'))lines.push('  修改方法　'+editHint(b));
  lines.push('')
 }
 return lines
}
