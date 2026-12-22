// One scrollable score. The upper image is always cropped from the original file.
let view=null;
function initialGuide(p){
 if(!p.source)return null;
 // A shared project can itself contain split or deleted bars. Its current
 // coordinates cannot be used as though they were in the original order.
 const src=[example,...seed.projects].find(q=>!q.state?.mapping&&q.source?.data===p.source.data&&q.initial?.bars?.length===p.initial.bars.length);
 if(src)return src.state.links;
 if(p.initialLinks&&p.initial.bars.every((_,b)=>boxValid(p.initialLinks[b])))return p.initialLinks
}
function resetPairs(){
 const src=initialGuide(P);
 // Older 3.0 libraries have the same bar rectangles but no note markers.
 // Supplement only exact source and bar matches, preserving any manual work.
 if(src){
  for(const [b,l] of Object.entries(P.state.links)){
   const k=P.state.mapping?P.state.mapping[b]?.b:b,entry=src[k];
   if(!entry||entry.page!==l.page||j(l.box)!==j(entry.box))continue;
   if(entry.heads&&(!l.heads||l.heads.length<entry.heads.length))l.heads=clone(entry.heads);
   if(entry.cuts&&!l.cuts)l.cuts=entry.cuts
  }
 }
 view={owner:P,refStates:effective(P.initial),known:src,edition:availableEdition(P),verified:verifiedSource(P),loading:false,problem:false,cache:new Map(),index:new Map(),matches:null,tried:false,paired:null,stamp:0};
 $('pairSwitch').checked=true;$('pairToggle').hidden=true;$('fullSource').hidden=!P.source;
 $('pairStatus').hidden=true;
}
function isPaired(){return !fixedNumbers()&&!P?.generatedStaff&&!!view?.paired&&$('pairSwitch').checked}
function pairStatus(t){$('pairStatus').hidden=!t;$('pairStatus').textContent=t}
function boxValid(l){return l?.page&&l.box?.length===4&&l.box[2]>0&&l.box[3]>0}
function guides(){
 const own=P.state.links;
 if(!P.source)return null;
 if(S().bars.every((_,b)=>boxValid(own[b])))return own;
 if(S().bars.length!==P.initial.bars.length||P.state.mapping?.some((m,k)=>!m||m.b!==k))return null;
 const links=view.known||view.matches;
 if(links&&S().bars.every((_,i)=>boxValid(links[i])))return links;
 return null
}
function hydrateGuides(v){
 // For a paired score with no preexisting coordinates, use an optical pass for
 // geometry only. Discard its notes and never overwrite the musician's score.
 if(v.tried||!P.source||!P.initial.bars.some(b=>b.notes?.length)||P.state.mapping||Object.values(P.state.links).some(boxValid))return;
 v.tried=true;
 const base=P.initial,q=project(base,P.source);
 readOptical(q,()=>{}).then(()=>{
   if(view!==v||P.state.mapping||Object.values(P.state.links).some(boxValid))return;
   const found=q.state.score.bars,original=base.bars;
   if(found.length!==original.length||!found.every((b,i)=>((b.notes||[]).filter(x=>x.p!=='R').length===(original[i].notes||[]).filter(x=>x.p!=='R').length)))return;
   v.matches=q.state.links;
   updateSheet();highlight(true)
 }).catch(()=>{})
}
function selectLayouts(){
 if(fixedNumbers()){
  view.paired=null;view.index.clear();
  $('pairToggle').hidden=true;$('showRef').hidden=!P.source;$('fullSource').hidden=!P.source;
  $('music').classList.remove('paired');pairStatus('');return
 }
 const links=P.numericSource?null:guides();
 if(!links&&!P.numericSource&&!P.generatedStaff)hydrateGuides(view);
 let matched=links?notation3.layout(S(),links):null;
 if(!matched?.length||!matched.every(r=>r.staff&&r.columns&&r.staff.box[2]>0&&r.staff.box[3]>0))matched=null;
 view.paired=matched;view.links=links;view.index.clear();
 if(matched)matched.forEach((r,i)=>{
   const baseline=P.state.mapping?P.state.mapping[r.start]?.b:r.start;
   const record=links[r.start];
   const known=view.known?.[baseline];
   const edges=record?.cuts??(known&&j(known.box)===j(record.box)?known.cuts:null);
   if(edges){
      const top=Math.min(...edges[0].map(a=>a[1])),bottom=Math.max(...edges[1].map(a=>a[1])),box=r.staff.box;
      if(top<box[1]+box[3]*.4&&bottom>box[1]+box[3]*.6&&bottom-top<box[3]*1.8){
        r.staff.cuts=edges;r.staff.box=[box[0],top,box[2],bottom-top]
      }
   }
   r.columns.forEach(c=>view.index.set(c.b,{r,i,c}))});
 $('pairToggle').hidden=!matched;
 $('showRef').hidden=!!matched||!P.source;
 $('fullSource').hidden=!P.source;
 $('music').classList.toggle('paired',isPaired());
 pairStatus(!P.numericSource&&!matched&&P.source&&S().bars.length>1?'原谱行未对齐，可点“查看原谱”核对。':matched&&view.matches===links?'谱行位置为自动匹配，请核对。':'')
}
const cropKey=r=>r.staff.page+':'+r.staff.box.join(',');
function cropPage(c,r){
 const [x,y,w,h]=r.staff.box;
 const out=document.createElement('canvas');
 const x0=Math.max(0,Math.round(c.width*x)),y0=Math.max(0,Math.round(c.height*y));
 out.width=Math.max(1,Math.min(c.width-x0,Math.round(w*c.width)));
 out.height=Math.max(1,Math.min(c.height-y0,Math.round(h*c.height)));
 const ctx=out.getContext('2d');ctx.drawImage(c,x0,y0,out.width,out.height,0,0,out.width,out.height);
 if(r.staff.cuts){
   ctx.fillStyle='white';
   for(let side=0;side<2;side++){
     let left=0;
     for(const [to,edge] of r.staff.cuts[side]){
        const right=clamp(Math.round(c.width*to)-x0,0,out.width),a=Math.round(c.height*edge)-y0;
        ctx.fillRect(left,side?a:0,right-left,side?out.height-a:a);left=right
     }
   }
 }
 return out
}
function attachCrops(v){
 if(v!==view||!isPaired())return;
 v.paired.forEach((r,k)=>{
   const canvas=v.cache.get(cropKey(r)),el=$('staff'+k);
   if(canvas&&el&&canvas.parentNode!==el){el.style.aspectRatio=canvas.width+'/'+canvas.height;el.prepend(canvas);el.classList.add('ready')}
 })
}
async function loadStrips(v){
 if(v.loading||v.problem||!isPaired())return;
 v.loading=true;
 try{
  pdfCache??=getDoc(P.source);
  const doc=await pdfCache;if(view!==v)return;
  while(view===v&&isPaired()){
   const pending=v.paired.filter(r=>!v.cache.has(cropKey(r)));
   if(!pending.length)break;
   const page=(pending.find(r=>B>=r.start&&B<=r.end)||pending[0]).staff.page;
   check(page<=doc.count,'原谱页数不符');
   const c=await doc.page(page,2380);if(view!==v||!isPaired())return;
   let count=0;
   for(let r of v.paired)if(r.staff.page===page&&!v.cache.has(cropKey(r))){v.cache.set(cropKey(r),cropPage(c,r));count++}
   c.width=1;attachCrops(v);
   if(count&&!v.positioned){v.positioned=true;if(B>0||I>0)reveal(point(B,I))}
  }
 }catch(e){
  if(view===v){v.problem=true;$('pairSwitch').checked=false;updateSheet();highlight(true);pairStatus('暂时无法显示对照行，可从“更多”下载原谱。')}
 }finally{v.loading=false}
}
function rowHTML(r,i){
 if(!r.staff)return '<div class="line" id="line'+i+'">'+r.svg+'</div>';
 const [,,w,h]=r.staff.box;
 const ratio=w/Math.max(.0001,h*(w>0.7&&h>.23?.707:1.415));
 const crop=view.cache.get(cropKey(r));
 const ar=crop?crop.width/crop.height:ratio;
 const desc='原五线谱，第 '+S().bars[r.start].id+' 至 '+S().bars[r.end].id+' 小节';
 return '<div class="line compareLine" id="line'+i+'" style="--lineWidth:'+Math.round(r.minWidth||790)+'px"><div class="staffStrip" role="img" aria-label="'+esc(desc)+'" style="aspect-ratio:'+ar+'" id="staff'+i+'"><i class="refFocus" hidden></i></div>'+r.svg+'</div>'
}
function jSame(a,b){return a&&b&&a.page===b.page&&j(a.box)===j(b.box)}
function paintRef(b=B,i=I,playing=false){
 if(fixedNumbers()){
  view.linkedRef?.classList.remove('linked');
  view.linkedRef=view.byCurrent?.get(b+':'+i)?.ref;
  view.linkedRef?.classList.add('linked');
  return
 }
 markWritten(b,i,playing);
 const old=$('music').querySelector('.refFocus:not([hidden])');if(old)old.hidden=true;
 if(!isPaired())return;
 const entry=view.index.get(b);if(!entry)return;
 const {r,i:idx,c}=entry,el=$('staff'+idx)?.querySelector('.refFocus');if(!el)return;
 const m=P.state.mapping,j=m?m[b]?.notes?.[i]:i,init=m?m[b]?.b:b;
 // Older split bars stored a truncated list indexed from zero. Never use
 // such a list with absolute source indexes, even after a version restore.
 const heads=view.links[b]?.heads,count=P.initial.bars[init]?.notes?.length;
 const known=jSame(view.links[b],view.known?.[init])?view.known[init].heads:null;
 const pos=(heads?.length===count?heads?.[j]:null)??(known?.length===count?known?.[j]:null);
 const [x,y,w,h]=r.staff.box;
 let a=c.left,z=c.right,top=.1,bottom=.9,exact=false;
 if(pos&&pos[0]+pos[2]/2>x&&pos[0]+pos[2]/2<x+w&&pos[1]+pos[3]/2>y&&pos[1]+pos[3]/2<y+h){
  a=clamp((pos[0]-x)/w,0,1);z=clamp((pos[0]+pos[2]-x)/w,0,1);
  top=clamp((pos[1]-y)/h,0,1);bottom=clamp((pos[1]+pos[3]-y)/h,0,1);exact=true
 }
 el.hidden=false;el.className='refFocus'+(playing?' listening':'')+(exact?' headSpot':'');
 el.style.cssText='left:'+100*a+'%;width:'+100*(z-a)+'%;top:'+100*top+'%;height:'+100*(bottom-top)+'%'
}
function updateSheet(){
 const staff=$('music'),y=staff.scrollTop,x=staff.scrollLeft;
 selectLayouts();
 const fixed=fixedNumbers(),written=showWritten(),paired=isPaired();
 staff.classList.toggle('fixedNumbers',fixed);
 if(!written){
  if(fixed){
   // Keep the source read-only even when a mark cannot be engraved in ABC.
   const lower=view.hideNumberReference?null:referenceRows(S(),rows);
   staff.innerHTML=rows.map((r,i)=>'<div class="line regenerated">'+r.svg+(lower?.[i].svg||'')+'</div>').join('')
  }else staff.innerHTML=(paired?view.paired:rows).map(rowHTML).join('')
 }
 // Describe the row we actually drew, including when staff layout fails.
 const kind=fixed?(written?'可编辑五线谱':'改稿（数字显示）'):written?'新排五线谱':paired?'五线谱原件':'';
 const lower=fixed?(P.origin.startsWith('简谱识谱草稿')?'识谱初稿（只读）':'导入简谱（只读）'):'可编辑简谱';
 $('staffKind').textContent=kind;
 $('numberKind').textContent=lower;
 $('lowerKey').hidden=fixed&&!!view.hideNumberReference;
 $('scoreGuide').classList.toggle('fixedNumbers',fixed);
 $('scoreGuide').hidden=!kind;
 staff.setAttribute('aria-label',kind?'上行是'+kind+($('lowerKey').hidden?'':'，下行是'+lower):lower);
 if(paired){attachCrops(view);loadStrips(view)}
 staff.scrollTop=y;staff.scrollLeft=x;
 // Rebuild on each render so the player never follows detached or renumbered notes.
 view.byOriginal=new Map();view.byCurrent=new Map();
 if(fixed)for(const g of all('.refNote',staff)){
  g.setAttribute('role','button');g.setAttribute('tabindex','0');
  g.setAttribute('aria-label','试听只读简谱，'+g.getAttribute('aria-label'));
  view.byOriginal.set(g.dataset.refB+':'+g.dataset.refI,{ref:g})
 }
 for(const node of all(fixed?'[data-pitch],.note':'.note',staff)){
  const key=node.dataset.pitch??(node.dataset.b+':'+node.dataset.i),[b,i]=key.split(':').map(Number);
  const pair={node,b,i},origin=firstPos(b,i);
  view.byCurrent.set(key,pair);
  if(origin.i==null)continue;
  const at=origin.b+':'+origin.i;
  pair.ref=view.byOriginal.get(at)?.ref;
  view.byOriginal.set(at,pair)
 }
 markIssues(staff);markEdits(staff,fixed);
}
$('pairSwitch').onchange=()=>{stop();updateSheet();highlight(true)};
