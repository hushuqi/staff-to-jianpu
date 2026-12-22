// Match an explicitly bundled edition only by identical source bytes.
function referenceProject(source){
 if(!source?.data||!seed.hasEdition)return null;
 return seed.projects.find(q=>q.origin?.startsWith('已保存的校订记录')&&q.source?.data===source.data)||null
}
function availableEdition(p){
 const ref=referenceProject(p.source);
 if(!ref||ref.initial.transpose!==p.state.score.transpose)return null;
 if(!p.origin.includes('识谱草稿')&&p.initial?.bars.some(b=>b.notes?.some(n=>n.trillSpan)))return null;
 return ref
}
async function openEdition(){
 const ref=view?.edition;if(!ref)return;
 const baseline=normalize(ref.initial);
 const saved=[...table.values()].find(q=>q!==P&&q.source?.data===P.source.data&&j(q.state.score)===j(baseline));
 remember();stop();
 if(saved)openEditor(saved);else await add(ref);
 toast('已打开按人工简谱校订的版本。原来的曲目和修改都在曲库。')
}
function combineCredits(...parts){
 const items=[],seen=new Set();
 for(const entry of parts){
   if(!entry)continue;
   for(const str of entry.split(/(?:\r?\n|　)+/)){
     const item=str.trim(),key=item.normalize('NFKC').replace(/\s/g,'').toLowerCase();
     if(key&&!seen.has(key)){seen.add(key);items.push(item)}
   }
 }
 return items.join('　')
}
async function readCredit(){
 const field=$('fcredit');if(!field)return;
 const by=await pdfCredits(P.source);
 if(!field.isConnected)return;
 if(by){field.value=combineCredits(field.value,by);field.focus()}
 else problem(new Error('未读到明确署名，请按原谱补录。'))
}
const termChoices=(id,words)=>'<div class="termOptions">'+words.map(t=>button('term',esc(t),'mini',t,'data-target="'+id+'"')).join('')+'</div>';
function expressionModal(){
 const n=note();if(!n)return;
 const hasTrill=n.trillSpan||n.tr;
 const selector=select('wedge','渐强或渐弱',[['','无'],['crescendo','渐强　＜'],['diminuendo','渐弱　＞']],n.wedge||'');
 modal('表情记号 · 第 '+bar().id+' 小节第 '+(I+1)+' 项',
   grid(selector+field('wedgeSpan','覆盖几项',n.wedgeSpan||1,'number','min="1" max="5000"'))+
   grid(select('printTrill','颤音',[['off','无'],['on','tr 颤音波线']],hasTrill?'on':'off')+field('trillSpan','覆盖几项',n.trillSpan||1,'number','min="1" max="5000"'))+
   field('above','音符上方文字',n.text||'','text','maxlength="50" placeholder="例如 rit. 或 Solo"')+
   termChoices('above',['rit.','a tempo','Solo','Tutti','Andante'])+
   notice('从选中的音开始计数，休止也算一项，可延伸到下一小节。上述记号用于读谱。演奏速度在“小节”里设置，颤音辅助音在“更多奏法”里填写。'),()=>{
    const w=val('wedge'),tr=val('printTrill')==='on',msg=val('above');
    const span=k=>{const x=Number(val(k));check(Number.isInteger(x)&&x>=1&&x<=5000,'覆盖项数请填 1 至 5000 的整数');return x};
    const a=w?span('wedgeSpan'):0,d=tr?span('trillSpan'):0;
    changed(()=>{
      const n=note();
      if(w){n.wedge=w;n.wedgeSpan=a}else{delete n.wedge;delete n.wedgeSpan}
      if(d)n.trillSpan=d;else{delete n.trillSpan;delete n.tr}
      if(msg)n.text=msg;else delete n.text
    });
    closeModal()
   },'应用记号');
 const sync=()=>{$('wedgeSpan').disabled=!val('wedge');$('printTrill').disabled=n.p==='R';$('trillSpan').disabled=val('printTrill')!=='on'};
 $('wedge').onchange=sync;$('printTrill').onchange=sync;sync()
}
function quickTriplet(){
 const n=note();if(!n)return;
 changed(()=>{if(n.tuplet?.join(':')==='3:2')delete n.tuplet;else n.tuplet=[3,2]})
}
// Before a structural edit, preserve the end of each existing phrase that
// crosses the edit. Both engravers count a full rest or an empty bar as one
// display position. A split alone changes no positions.
function adjustSpans(b,i,removed,added){
 const bars=S().bars;
 if(b>=bars.length)return;
 const items=[];
 let at,overflow=false;
 for(const [k,m] of bars.entries()){
  if(k===b)at=items.length+i;
  if(m.notes?.length)items.push(...m.notes);else items.push(null)
 }
 for(let k=0;k<at;k++){
  const n=items[k];if(!n)continue;
  for(const key of ['slur','wedgeSpan','trillSpan']){
   const span=n[key];
   // Do not extend an unfinished phrase while the musician is typing it.
   if(!span||k+span<=at||k+span>items.length)continue;
   // A removed endpoint retreats to the last item before the cut.
   const next=k+span<=at+removed?at-k:span-removed+added;
   if(next>5000){overflow=true;continue}
   if(key==='slur'&&next<2)delete n.slur;
   else n[key]=next
  }
 }
 if(overflow)queueMicrotask(()=>toast('有连奏或表情记号超过 5000 项，已保留原长度，请复核终点。'))
}
function restSequence(){
 const b=B,first=bar().id;
 modal('连续休止',field('restCount','共休止几小节（含当前小节）',4,'number','min="2" max="128"')+
   notice('把第 '+first+' 小节改为休止，并在它后面增加其余休止小节。后面的音乐整体顺延。适合原谱把多小节休止合写在一格的情况。')+
   (bar().notes?.length?notice('当前小节内容将被替换，可用撤销恢复。','warn'):''),()=>{
   const total=Number(val('restCount')),grow=total-1;
   check(Number.isInteger(total)&&total>=2&&total<=128,'请填 2 至 128 的整数');
   changed(()=>{
     const s=S(),at=b+1,cur=bar(),source=P.state.links[b];
     clearNotes(total);delete cur.notes;delete cur.actual;cur.rest=true;
     const tail=Array.from({length:grow},()=>({rest:true}));
     if(cur.repeat_end){tail.at(-1).repeat_end=true;delete cur.repeat_end}
     for(let i=0;i<grow;i++)reindex(at,0,1,true);
     s.bars.splice(at,0,...tail);
     s.bars.forEach((m,i)=>m.id=s.bars[0].id+i);
     if(source?.box)for(let i=at;i<at+grow;i++)P.state.links[i]={page:source.page,y:source.y,box:source.box.slice()};
     if(s.play)s.play=s.play.flatMap(k=>k===first?Array.from({length:total},(_,i)=>k+i):[k>first?k+grow:k]);
     I=0;tab='bar'
   });closeModal();toast('已设为连续 '+total+' 小节休止，可点撤销恢复。')
  },'应用连续休止')
}
function splitMeasure(){
 if(I<1||!note())return;
 changed(()=>{
   const at=B+1,id=bar().id,seq=S().bars,offset=I,cur=bar();
   // The original coordinate is kept for both sides of an unsegmented bar.
   const map=mapping()[B],link=P.state.links[B],moved={},tail={notes:cur.notes.splice(offset)};
   if(cur.repeat_end){tail.repeat_end=true;delete cur.repeat_end}
   for(const [key,value] of Object.entries(P.state.flags)){
     const [b,i]=key.split(':').map(Number);
     if(b===B&&i>=offset){moved[at+':'+(i-offset)]=value;delete P.state.flags[key]}
   }
   reindex(at,0,1,true);
   if(map)P.state.mapping[at]={b:map.b,notes:map.notes.splice(offset)};
   Object.assign(P.state.flags,moved);
   // Both fragments still index noteheads by the full original bar's positions.
   if(link?.box)P.state.links[at]=clone(link);
   seq.splice(at,0,tail);seq.forEach((x,i)=>x.id=seq[0].id+i);
   if(S().play)S().play=S().play.flatMap(k=>k===id?[id,id+1]:[k>id?k+1:k]);
   B=at;I=0;tab='bar'
 });$('panel').scrollTop=0;toast('已在所选音前分节。可在“小节”中调整拍号。')
}
