// Experimental optical reader for a single horizontal numbered-music part.
// The caller supplies the pitch basis. No score names, example data or network.
function scanNumbers(canvas,settings){
 const bars=[], warnings=[], st=effective({...settings,bars:[{}]})[0];
 const W=canvas.width,H=canvas.height;
 const fail=message=>({bars:[],warnings:[message]});
 if(!W||!H||W*H>24000000)return fail('图片为空或过大，请裁成宽约 2000 像素的单页。');
 function raster(c){
  const {width:w,height:h}=c, p=c.getContext('2d',{willReadFrequently:true}).getImageData(0,0,w,h).data;
  const ink=new Uint8Array(w*h);
  for(let i=0,k=0;i<ink.length;i++,k+=4)
   ink[i]=(1020-p[k]-2*p[k+1]-p[k+2])*p[k+3]>82000?1:0;
  return ink
 }
 // Eight-connected components. Keep ink available for classifying glyphs.
 function components(img,w,h){
  const stack=[0], shapes=[];
  for(let start=0;start<img.length;start++)if(img[start]===1){
   let l=w,r=0,t=h,b=0,n=0;
   stack[0]=start; img[start]=2;
   while(stack.length){
    let k=stack.pop(),x=k%w,y=(k-x)/w;
    l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);n++;
    for(let a=Math.max(0,x-1);a<=Math.min(w-1,x+1);a++){
     for(let m=Math.max(0,y-1)*w+a;m<=Math.min(h-1,y+1)*w+a;m+=w)
      if(img[m]===1){stack.push(m);img[m]=2}
    }
   }
   if(n>1)shapes.push({l,r,t,b,n,w:r-l+1,h:b-t+1,x:(l+r)/2,y:(t+b)/2,fill:n/((r-l+1)*(b-t+1))});
   if(shapes.length>65000)return []
  }
  return shapes
 }
 // Area-normalized binary glyph samples, independent of page resolution.
 const nx=10, ny=14;
 function feature(img,stride,c){
  const f=new Float32Array(nx*ny),dx=nx/c.w,dy=ny/c.h;
  for(let j=0;j<c.h;j++)for(let i=0;i<c.w;i++){
   if(!img[(c.t+j)*stride+c.l+i])continue;
   let x=i*dx,y=j*dy;
   for(let a=Math.floor(x);a<Math.min(nx,x+dx);a++)
    for(let b=Math.floor(y);b<Math.min(ny,y+dy);b++)
     f[b*nx+a]+=(Math.min(a+1,x+dx)-Math.max(a,x))*(Math.min(b+1,y+dy)-Math.max(b,y));
  }
  return f
 }
 function alphabet(){
  const el=document.createElement('canvas');el.width=el.height=96;
  const g=el.getContext('2d',{willReadFrequently:true}),set=[];
  for(const family of ['Arial','Times New Roman','Verdana','serif','sans-serif','Songti SC','PingFang SC'])
  for(const weight of [400,700])for(const ch of '0123456789#♯♭♮b'){
   g.clearRect(0,0,96,96);g.font=weight+' 56px "'+family+'", '+(family==='serif'?'serif':'sans-serif');
   g.fillText(ch,15,68);
   const img=raster(el), c=components(img,96,96).sort((a,b)=>b.n-a.n)[0];
   if(c&&c.h>18)set.push({ch,f:feature(img,96,c),ratio:c.w/c.h})
  }
  return set
 }
 const patterns=scanNumbers.patterns||(scanNumbers.patterns=alphabet());
 const img=raster(canvas), shapes=components(img,W,H);
 function match(c){
  if(c.ch!==undefined)return c;
  let f=feature(img,W,c),scores={};c.err=Infinity;c.ch='';
  for(const p of patterns){
   let sum=0;
   for(let k=0;k<f.length;k++){const q=f[k]-p.f[k];sum+=q*q}
   const error=sum/f.length+0.028*Math.abs(Math.log((c.w/c.h)/p.ratio));
   if(error<c.err){c.err=error;c.ch=p.ch}
   if(!(p.ch in scores)||error<scores[p.ch])scores[p.ch]=error;
  }
  // A plain sans-serif 1 can be narrower than every installed face.
  if(c.w<.50*c.h&&c.fill>.29&&c.fill<.84&&scores[1]<.205&&scores[1]<c.err+.04){
   c.ch='1';c.err=Math.min(.11,scores[1])
  }
  if(c.ch==='8'&&c.err>.036){
   let k=Object.keys(scores).filter(c=>/[0-7]/.test(c)).sort((a,b)=>scores[a]-scores[b])[0];
   if(scores[k]<c.err+.05){c.ch=k;c.err=scores[k];c.unsure=true}
  }
  c.gap=Math.min(...Object.keys(scores).filter(k=>k!==c.ch).map(k=>scores[k]))-c.err;
  return c
 }
 const glyphs=shapes.filter(c=>c.h>=Math.max(7,W/285)&&c.h<=Math.min(W*.35,H*.95)&&c.w>=c.h*.14&&c.w<=c.h*1.16&&c.fill>.095&&c.fill<.86);
 if(glyphs.length>5000)return fail('页面杂点过多，请裁出简谱区域。');
 const digits=glyphs.filter(c=>match(c).err<.139&&/[0-7]/.test(c.ch));
 const rows=[];
 for(const c of digits.sort((a,b)=>a.y-b.y)){
  let row=rows.find(r=>Math.abs(r.y-c.y)<.26*r.h&&Math.abs(r.h-c.h)<.24*r.h);
  if(!row){row={y:c.y,h:c.h,d:[]};rows.push(row)}
  const n=row.d.length;
  row.y=(row.y*n+c.y)/(n+1);row.h=(row.h*n+c.h)/(n+1);row.d.push(c)
 }
 function lines({y,h}){
  return shapes.filter(c=>Math.abs(c.y-y)<.27*h&&c.h>=.85*h&&c.h<2.95*h&&c.w<h*.29&&c.fill>.65&&
    (c.h>1.2*h||c.fill>.91))
 }
 const candidates=rows.filter(r=>{
  r.div=lines(r);
  return r.d.length>=3||(r.div.length&&r.d.length)
 });
 // In a tightly cropped one-line fragment the barlines can be outside the image.
 if(!candidates.length&&rows.length===1&&rows[0].d.every(d=>d.err<.12)&&
    shapes.filter(c=>c.h>.6*rows[0].h).length===rows[0].d.length)candidates.push(rows[0]);
 if(!candidates.length)return fail('未找到横排数字谱行，请裁掉边框、摆正原谱或改用文字简谱。');
 const best=candidates.map(r=>({h:r.h,score:candidates.filter(s=>Math.abs(1-s.h/r.h)<.15).reduce((n,s)=>n+s.d.length*(s.div.length?4:1),0)})).sort((a,b)=>b.score-a.score)[0];
 const systems=candidates.filter(r=>Math.abs(r.h/best.h-1)<.19);
 const uncertain=[],missed=[];
 let meter=st.meter;
 for(const row of systems){
  const {y,h}=row,near=shapes.filter(c=>Math.abs(c.y-y)<2.7*h);
  const digits=row.d.filter(c=>!row.div.includes(c));
  const dot=c=>c.w>=h*.075&&c.h>=h*.075&&c.w<=h*.345&&c.h<=h*.345&&c.w/c.h>.62&&c.w/c.h<1.53&&c.fill>.565;
  const dots=near.filter(dot),dashes=[],signatures=[],rests=[];
  for(const m of near){
   if(Math.abs(m.y-y)>.23*h)continue;
   if(m.w>h*2.35&&m.h>=.32*h&&m.h<1.38*h){
    const label=near.filter(c=>Math.abs(c.x-m.x)<h*.73&&c.y<y-.3*h&&c.y>y-1.5*h&&c.h>.37*h&&c.h<1.1*h&&c.w<h&&match(c).err<.118&&/\d/.test(c.ch)).sort((a,b)=>a.x-b.x);
    let count=+label.map(c=>c.ch).join('');
    if(count>1&&count<100)rests.push({x:m.x,count});
   }
   if(m.w<.308*h||m.h>.23*h||m.w/m.h<1.9||m.fill<.47||m.w>h*2.55)continue;
   const fraction=near.filter(c=>Math.abs(c.x-m.x)<h*.18&&Math.abs(c.y-y)<.89*h&&c.h>.4*h&&c.h<.91*h&&c.w<1.02*h&&match(c).err<.155);
   const top=fraction.find(c=>c.y<y-.24*h),bottom=fraction.find(c=>c.y>y+.24*h);
   if(top&&bottom&&/[1-9]/.test(top.ch)&&/[248]/.test(bottom.ch)){
    signatures.push({x:m.x,meter:top.ch+'/'+bottom.ch})
   }else if(m.w<1.65*h)dashes.push(m)
  }
  // Only a paired parenthesis enclosing one altered scale degree above a
  // double bar can change the signature here. Never change the pitch basis.
  const keys=[];
  for(const line of row.div){
   if(!row.div.some(d=>d.x<line.x&&line.x-d.x<.46*h)||!digits.some(d=>d.x>line.x))continue;
   const header=near.filter(m=>m.b<line.t&&m.y>y-2.65*h&&Math.abs(m.x-line.x)<1.25*h&&m.h>.46*h&&m.h<1.38*h&&m.w<.92*h).sort((a,b)=>a.x-b.x);
   const [left,mark,degree,right]=header;
   let found=false;
   if(header.length===4&&left.w<.38*h&&right.w<.38*h&&Math.abs(left.y-right.y)<.14*h&&
    /[♯♭#b]/.test(match(mark).ch)&&mark.err<.151&&/[1-7]/.test(match(degree).ch)&&degree.err<.105){
    const target=/[♯#]/.test(mark.ch)?1:-1, signatures=[];
    for(let signature=-7;signature<=7;signature++){
     const state={...st,signature};
     if([1,2,3,4,5,6,7].every(d=>defAlt(state,d)===(d===+degree.ch?target:0)))signatures.push(signature)
    }
    if(signatures.length===1){
     keys.push({x:line.x+.01,signature:signatures[0],label:(target===1?'♯':'♭')+degree.ch});
     found=true
    }
   }
   if(!found&&header.length>1)keys.push({x:line.x+.01})
  }
  const events=[...keys,...row.div.map(c=>({x:c.x,end:true})),...signatures,...rests,...digits.map(c=>({x:c.x,c})),...dashes.map(c=>({x:c.x,dash:true}))].sort((a,b)=>a.x-b.x);
  let bar={notes:[]},prev,amb=false,lastX=-Infinity;
  function flush(){
   if(bar.notes.length){
    if(amb)uncertain.push(bars.length+1);
    bars.push(bar);bar={notes:[]};
   }
   amb=false;prev=null
  }
  // A triplet may be raised above octave dots and articulation marks.
  // Use its own search band so the extra height cannot affect other symbols.
  const above=shapes.filter(m=>m.y<y-.97*h&&m.y>y-3.35*h);
  function hasTriplet(first,middle,last){
   const center=(first.x+last.x)/2;
   if(Math.abs(middle.x-center)>.55*h)return false;
   return above.some(m=>{
    if(m.h<.39*h||m.h>.8*h||m.w>.85*h||Math.abs(m.x-center)>.32*h||match(m).ch!=='3'||m.err>=.2)return false;
    if(m.y>y-2.7*h)return true;
    // Further up, a bare 3 might instead be a bar number or a lyric.
    // Require both arms of a bracket terminating over the outer notes.
    const arm=a=>a.h<.66*h&&a.w>.38*h&&a.w>a.h&&Math.abs(a.y-m.y)<.42*h;
    return above.some(a=>arm(a)&&a.r<m.l&&m.l-a.r<.62*h&&Math.abs(a.l-first.x)<.53*h)&&
           above.some(a=>arm(a)&&a.l>m.r&&a.l-m.r<.62*h&&Math.abs(a.r-last.x)<.53*h)
   })
  }
  function extend(){
   if(!prev){amb=true;return}
   let length=dur(prev.d)+1;
   const d=['h','h.','w','w.','w..'].find(d=>dur(d)===length);
   if(d){prev.d=d;return}
   if(prev.p!=='R')prev.tie=true;
   prev={p:prev.p,d:'q'};bar.notes.push(prev);amb=true;
  }
  if(!row.div.length&&digits.length>5)warnings.push('有一行未找到小节线，已按整行录入，请检查分小节。');
  for(let i=0;i<events.length;i++){
   const {x,c,dash,end,count,meter:change}=events[i],next=events[i+1]?.x??Infinity,previous=lastX;
   lastX=x;
   if(end){flush();continue}
   if(keys.includes(events[i])){
    const key=events[i],where='本页第 '+(bars.length+1)+' 小节双线处';
    if(key.signature!=null){
     st.signature=bar.signature=key.signature;
     warnings.push(where+'识别到（'+key.label+'），已按此变更调号，请核对。')
    }else warnings.push(where+'上方有未识别的标记，请检查调号。');
    continue
   }
   if(change){
    if(change!==meter&&events.slice(i+1).some(v=>v.c||v.count)){meter=change;bar.meter=meter}
    continue
   }
   if(count){
    flush();
    for(let k=0;k<count;k++){bar.rest=true;bars.push(bar);bar={notes:[]}}
    warnings.push('识别到连续休止 '+count+' 小节，请核对数字。');continue
   }
   if(dash){extend();continue}
   if(c.gap<.009||c.err>.097||c.unsure)amb=true;
   const below=near.filter(a=>a.w>=.4*h&&a.h<=.2*h&&a.fill>.49&&a.l<=x&&a.r>=x&&a.t>c.b&&a.y<c.b+.77*h);
   const vertical=dots.filter(a=>Math.abs(a.x-x)<.225*h&&(a.b<c.t||a.t>c.b)&&Math.abs(a.y-y)<1.56*h);
   const up=vertical.filter(a=>a.y<y).length, down=vertical.length-up;
   const right=dots.filter(a=>a.x>c.r&&a.x<next-h*.24&&a.x<c.r+h*1.45&&Math.abs(a.y-y)<.23*h);
   const accidental=near.find(a=>a.x>previous+h*.19&&a.r<c.l&&a.r>c.l-.53*h&&a.y<y+.09*h&&a.y>y-.8*h&&a.h>.43*h&&a.h<1.38*h&&a.w>.11*h&&a.w<.9*h&&a.fill<.8);
   let alt;
   if(accidental){
    const a=match(accidental);
    if(a.err<.15&&/[#♯b♭♮]/.test(a.ch))alt=({'#':1,'♯':1,b:-1,'♭':-1,'♮':0})[a.ch];
    else{
     // Music-font natural signs often have no corresponding system glyph.
     const f=feature(img,W,a),sum=(x0,x1,y0,y1)=>{
      let n=0;for(let j=y0;j<y1;j++)for(let k=x0;k<x1;k++)n+=f[j*nx+k];return n
     };
     if(sum(0,5,0,3)>3&&sum(5,10,11,14)>3&&sum(5,10,0,3)<2.4&&sum(0,5,11,14)<2.4)alt=0;
     else if(sum(0,5,0,3)>3&&sum(5,10,0,3)<1.5)alt=-1;
     else if(a.w/a.h>.41&&sum(5,10,0,3)>1.5)alt=1;
     amb=true;
    }
   }
   if((up&&down)||below.length>4||right.length>2||Math.abs(up-down)>3)amb=true;
   const d='qestx'[Math.min(below.length,4)]+'.'.repeat(Math.min(3,right.length));
   try{prev={p:makePitch(st,+c.ch,Math.min(3,Math.max(-3,up-down)),alt),d}}
   catch{missed.push(bars.length+1);prev=null;continue}
   bar.notes.push(prev);
   // A centered small 3 above three neighboring short notes is a tuplet.
   const a=events[i+1]?.c,b=events[i+2]?.c;
   if(a&&b&&'estx'.includes(d)&&hasTriplet(c,a,b)){
    prev.tuplet=[3,2];amb=true
   }
  }
  flush()
 }
 if(!bars.length)return fail('没有读到可用音符，请裁出谱行后重试。');
 const locations=arr=>[...new Set(arr)].slice(0,12).join('、')+(arr.length>12?' 等':'');
 if(uncertain.length)warnings.push('本页第 '+locations(uncertain)+' 小节有形状不确定的符号，请对照原谱。');
 if(missed.length)warnings.push('本页第 '+locations(missed)+' 小节有音超出范围，已跳过，请补录。');
 warnings.push('图片试识别仅供校对。请核对调号、八度点、变音、时值、拍号和小节线，补录连线、反复与演奏标记。');
 return {bars,warnings}
}
