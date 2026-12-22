// Deleting a note and typing it back can restore the entire bar. Reattach
// its original note positions only when the full sequence matches exactly
// and no other fragment of this source bar is still present.
function restoreNoteLinks(original,score,mapping){
 if(!mapping)return;
 const seen=new Set(),split=new Set();
 for(const m of mapping)if(m){
  if(seen.has(m.b))split.add(m.b);
  seen.add(m.b)
 }
 for(const [b,m] of mapping.entries()){
  if(!m||split.has(m.b)||m.notes.every((i,k)=>i===k))continue;
  const notes=score.bars[b].notes;
  if(notes&&j(notes)===j(original.bars[m.b]?.notes))m.notes=notes.map((_,i)=>i)
 }
}
// Edits use the project's original note coordinates. Independent editions
// still use compare(), since they have no shared editing history.
function editorChanges(original,score,mapping){
 const changes=compareHeader(original,score),bars=new Map(),notes=new Map();
 const src=original.bars,dst=score.bars,groups=new Map();
 // A fully reimported score has no individual links. Compare it in score order.
 const linked=mapping?.some(m=>m&&src[m.b]);
 const source=b=>linked?mapping[b]?.b:b;
 // A global meter edit belongs to the header. Compare local overrides on that baseline.
 const meter=parts=>{let m=score.meter;return parts.bars.map(bar=>m=bar.meter??m)};
 const oldMeters=meter(original),newMeters=meter(score);
 const mark=(b,label='已改')=>{if(!bars.has(b)||label!=='已改')bars.set(b,label)};
 const change=(b,k,old,now,label,sourceBar)=>{
  changes.push({b,i:0,k,old,now,scope:'bar',sourceBar});mark(b,label)
 };
 for(let b=0;b<dst.length;b++){
  const a=source(b);
  if(!src[a])continue;
  if(!groups.has(a))groups.set(a,[]);
  groups.get(a).push(b)
 }
 const attrs={mark:'排练号',ending:'跳房子',text:'小节文字',signature:'调号',beat:'速度单位',bpm:'速度',anchor:'中音 1',label:'实音',actual:'小节长度',repeat_start:'反复起',repeat_end:'反复止',double:'双小节线',break_before:'另起行',rest:'整小节休止'};
 const renumber=changes.find(d=>d.k==='首小节编号');
 if(renumber){renumber.scope='bar';mark(0)}
 const used=new Map(),unchanged=new Set();
 for(const [b,bar] of dst.entries()){
  const a=source(b),old=src[a],siblings=groups.get(a);
  const split=siblings?.length>1,first=siblings?.[0]===b;
  if(!old)change(b,'新增小节','无','有','新增');
  else{
   if(split){
    if(first)change(b,'分节','原第 '+old.id+' 小节',siblings.map(k=>dst[k].id).join('、')+' 小节');
    else mark(b)
   }
   if(oldMeters[a]!==newMeters[b])change(b,'拍号',oldMeters[a],newMeters[b]);
   for(const [key,name] of Object.entries(attrs)){
    const before=key==='repeat_end'?siblings.at(-1)===b:first;
    const prev=before?old[key]:undefined;
    if(prev!==bar[key])change(b,name,prev,bar[key])
   }
  }
  // Re-entering the original sequence clears the marks, even after deleting a note.
  const identical=old&&!split&&j(old.notes)===j(bar.notes);
  if(identical||bar.rest){if(!split)unchanged.add(a);continue}
  for(const [i,n] of (bar.notes||[]).entries()){
   const ref=linked?mapping[b]?.notes?.[i]:i,prev=old?.notes?.[ref];
   if(prev)used.set(a+':'+ref,b);
   if(j(prev)===j(n))continue;
   changes.push({b,i,k:'音符',old:prev,now:n,scope:'note',sourceBar:a});
   notes.set(b+':'+i,prev?'已改':'新增');mark(b)
  }
 }
 // A removed item has no symbol to frame. Mark its bar or the adjacent boundary.
 let next=dst.length;
 for(let a=src.length-1;a>=0;a--){
  const group=groups.get(a),bar=src[a];
  if(!group){
   const b=Math.min(next,dst.length-1);
   change(b,'删除原第 '+bar.id+' 小节','有','无','原第'+bar.id+'节已删');
   continue
  }
  next=group[0];
  if(unchanged.has(a))continue;
  let b=next;
  for(const [i,n] of (bar.notes||[]).entries()){
   const at=used.get(a+':'+i);
   if(at!=null)b=at;
   else if(!dst[b].rest)change(b,'删除原第 '+(i+1)+' 项',n,undefined,'已改',a)
  }
 }
 changes.sort((a,b)=>a.b-b.b||a.i-b.i);
 return {changes,bars,notes}
}
function editTag(label){
 return label?'<span class="editTag">'+esc(label)+'</span>':''
}
// The badge is added to the interactive bar number, never to the exported SVG.
// Measure available space first so rehearsal numbers and endings stay visible.
function markEdits(staff,fixed){
 const {bars,notes}=view.edits;
 for(const g of all(fixed?'.note,[data-pitch]':'.note',staff)){
  const key=g.dataset.pitch??(g.dataset.b+':'+g.dataset.i),edited=notes.get(key);
  g.classList.toggle('flagged',Object.hasOwn(P.state.flags,key));
  if(!edited)continue;
  g.classList.add('changed');g.setAttribute('aria-label',g.getAttribute('aria-label')+'，'+edited)
 }
 if(!bars.size)return;
 const badges=[];
 for(const g of all('[data-bar]',staff)){
  const b=+g.dataset.bar,tag=bars.get(b);if(!tag)continue;
  const label=g.querySelector('text'),box=label.getBBox(),target=g.querySelector('rect').getBBox();
  const written=!!g.closest('.written');
  const y=+label.getAttribute('y');
  let x=box.x+box.width+8,end=target.x+target.width;
  if(written){
   const next=g.ownerSVGElement.querySelector('[data-bar="'+(b+1)+'"]');
   end=next?+next.querySelector('text').getAttribute('x')-6:g.ownerSVGElement.viewBox.baseVal.width-5
  }else{
   const rehearsal=g.querySelector('.rehearsal'),ending=g.querySelector(':scope > text:nth-of-type(2)');
   if(rehearsal){const r=rehearsal.getBBox();x=Math.max(x,r.x+r.width+6+(g.classList.contains('hasIssue')?10:0))}
   if(ending)end=Math.min(end,ending.getBBox().x)
  }
  badges.push({g,tag,box,x,y,end})
 }
 for(const {g,tag,box,x,y,end} of badges){
  g.classList.add('editedBar');
  g.setAttribute('aria-label',g.getAttribute('aria-label')+'，'+tag);
  const width=tag.length*13+10,space=end-x;
  const svg=(name,attrs)=>{
   const el=document.createElementNS('http://www.w3.org/2000/svg',name);
   for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v);
   return el
  };
  const badge=svg('g',{class:'editBadge','aria-hidden':'true','pointer-events':'none',stroke:'none'});
  if(space>=38){
   const full=space>=width+2,w=full?width:36;
   badge.append(svg('rect',{x,y:y-14,width:w,height:18,rx:5}));
   const text=svg('text',{x:x+w/2,y:y-.5,'text-anchor':'middle','font-size':12.5,'font-weight':600});
   text.textContent=full?tag:'删节';badge.append(text)
  }else{
   badge.append(svg('rect',{x:box.x-1,y:y+3,width:box.width+2,height:3.5,rx:1.75}))
  }
  g.append(badge)
 }
}
