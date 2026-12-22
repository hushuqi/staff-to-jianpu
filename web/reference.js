// Project an immutable numbered score onto the line breaks of the editable
// staff. A missing mapping is only an identity on an unchanged bar count.
function referenceRows(score,lines){
 const source=P.initial,map=P.state.mapping,count=source.bars.length;
 const actual=lines.some(l=>l.start==null||l.end==null)?notation3.layout(score):lines;
 const origin=b=>map?map[b]?.b:score.bars.length===count?b:null;
 let next=0;
 const plan=lines.map(({edges},line)=>{
  const {start,end}=actual[line],size=end-start+1;
  const x=edges?.length===size+1&&edges.every((v,i)=>Number.isFinite(v)&&v>=0&&v<=1&&(!i||v>edges[i-1]))
    ?edges:Array.from({length:size+1},(_,i)=>.013+.974*i/size);
  const cells=[];
  for(let bar=start;bar<=end;bar++){
   const b=origin(bar),right=x[bar-start+1];
   if(!Number.isInteger(b)||b<0||b>=count){
    cells.push({b:null,right,label:'无原谱'});continue
   }
   if(b<next){
    // A staff bar may have been split in two. The original is shown once.
    if(cells.at(-1)?.b===b)cells.at(-1).right=right;
    else cells.push({b:null,right,label:'续第 '+source.bars[b].id+' 节'});
    continue
   }
   while(next<b)cells.push({b:next++,right:x[bar-start],removed:true});
   cells.push({b:next++,right});
  }
  return {line,start,end,left:x[0],cells}
 });
 if(!plan.length)return [];
 const tail=plan.at(-1).cells;
 while(next<count)tail.push({b:next++,right:tail.at(-1).right,removed:true});

 // Keep long stretches of removed bars readable. They continue below their
 // neighboring staff line instead of squeezing an entire section into a gap.
 const strips=[];
 for(const row of plan){
  if(row.cells.length<=7||!row.cells.some(c=>c.removed)){strips.push(row);continue}
  for(let i=0;i<row.cells.length;i+=5){
   const group=row.cells.slice(i,i+5);
   const cells=group.map((c,j)=>({...c,right:.013+.974*(j+1)/group.length}));
   strips.push({...row,left:.013,cells});
  }
 }
 const numbered=notation3.layout(source,null,null,strips);
 const groups=plan.map(()=>[]);
 let k=0;
 for(const strip of strips){
  if(strip.cells.some(c=>c.b!=null)){
   groups[strip.line].push(numbered[k++]);continue
  }
  // No source note at all on this line. Do not invent a rest or an input box.
  const label=strip.cells.every(c=>c.label==='无原谱')?'本行无对应原谱':'本行接续上一行原谱';
  groups[strip.line].push({height:46,svg:'<svg><text class="noReference" x="450" y="27" text-anchor="middle" font-size="14" fill="#506a6c">'+label+'</text></svg>'})
 }
 return plan.map(({start,end},i)=>{
  let height=0;
  const items=groups[i],body=items.map(r=>{
   const y=height;height+=r.height;
   const content=r.svg.slice(r.svg.indexOf('>')+1,r.svg.lastIndexOf('</svg>'));
   return y?'<g transform="translate(0 '+y+')">'+content+'</g>':content
  }).join('');
  const svg='<svg class="referenceNumbers" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 '+height+'" width="100%" style="display:block;height:auto" font-family="Arial,Helvetica,PingFang SC,Microsoft YaHei,sans-serif">'+body+'</svg>';
  return {start,end,svg,height,columns:items.flatMap(r=>r.columns||[]),minWidth:Math.max(700,...items.map(r=>r.minWidth||0))}
 })
}
