'use strict';
const $=s=>document.getElementById(s), all=(sel,p=document)=>Array.from(p.querySelectorAll(sel)), clone=x=>structuredClone(x), esc=x=>String(x??'').replace(/[&<>"']/g,a=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[a])), j=x=>JSON.stringify(x), check=(x,msg)=>{if(!x)throw Error(msg)};
const encode64=u=>{let t='';for(let i=0;i<u.length;i+=32768)t+=String.fromCharCode(...u.subarray(i,i+32768));return btoa(t)}, decode64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0)), str=u=>new TextDecoder().decode(u), pack=o=>encode64(new TextEncoder().encode(j(o))), unpack=b=>JSON.parse(str(decode64(b)));
const uid=()=>crypto.randomUUID(), now=()=>Date.now(), fmt=n=>new Date(n).toLocaleString('zh-CN',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false});
const seed=unpack($('seed').textContent),example=unpack($('example').textContent), pristine='<!doctype html>\n'+document.documentElement.outerHTML;
const num=(v,f=0)=>Number.isFinite(+v)?+v:f, clamp=(n,m,M)=>Math.max(m,Math.min(n,M)), truth=t=>t==='true'||t===true;
function download(name,data,mime='application/json'){
 const a=document.createElement('a'),url=URL.createObjectURL(data instanceof Blob?data:new Blob([data],{type:mime}));a.href=url;a.download=name.replace(/[\\/:*?"<>|\x00-\x1f]/g,'-');document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000)
}
function standalone(data){
 const t='<script id="seed" type="text/plain">',start=pristine.indexOf(t)+t.length,end=pristine.indexOf('<',start);
 return pristine.slice(0,start)+pack(data)+pristine.slice(end)
}
const letters='CDEFGAB',offsets=[0,2,4,5,7,9,11],alters=['bb','b','','#','##'],octave=x=>Math.floor(x/7),mod=(x,b=7)=>(x%b+b)%b,altName=n=>alters[n+2],signs=['𝄫','♭','♮','♯','𝄪'],durCodes='x tseqhw'.replace(' ',''),durations={x:1/16,t:1/8,s:.25,e:.5,q:1,h:2,w:4,g:0},dyns='ppp pp p mp mf f ff fff sf sfz'.split(' ');
const meterRE=/^[1-9]\d?\/(1|2|4|8|16|32)$/,durRE=/^(?:[xtseqhw]\.{0,3}|g)$/,pitchRE=/^[CDEFGAB](?:bb|##|b|#)?-?\d$/;
function dur(d){return d?durations[d[0]]*(2-2**(1-d.length)):0}
function frac(f){let [a,b]=String(f).split('/');return Number(a)/Number(b??1)}
function pinfo(p){if(p==='R')return{letter:0,midi:0};let m=p.match(/^([A-G])([b#]*)(-?\d)$/);check(m,'无效音名 '+p);let k=letters.indexOf(m[1]);return{letter:(+m[3])*7+k,midi:(+m[3]+1)*12+offsets[k]+alters.indexOf(m[2])-2}}
function effective(s){let st={},out=[];for(const bar of s.bars){for(const k of ['anchor','signature','label','beat','bpm','meter'])st[k]=bar[k]??st[k]??s[k];let a=pinfo(st.anchor);out.push({...st,...a,transpose:s.transpose})}return out}
// Files store meter changes at the start of a run. Bound a manual edit to
// one bar, preserving the following run (including an explicit change).
function setBarMeter(score,index,value,states){
 const current=score.bars[index],next=score.bars[index+1];
 const inherited=states[index-1]?.meter??score.meter;
 const target=value||inherited;
 if(target===states[index].meter)return;
 check(meterRE.test(target),'拍号请按 2/4、3/4 或 6/8 这样的格式填写');
 if(next&&next.meter==null)next.meter=states[index+1].meter;
 if(target===inherited)delete current.meter;
 else current.meter=target
}
function defAlt(st,d){let pos=st.letter+d-1,sig=st.signature;return (octave(pos)+1)*12+offsets[mod(pos)]+Math.sign(sig)*(sig>0?'FCGDAEB':'BEADGCF').slice(0,Math.abs(sig)).includes(letters[mod(pos)])-st.midi-offsets[d-1]}
function number(st,n){
 if(!n||n.p==='R')return {d:0,o:0,a:0,midi:0};
 const {midi,letter}=pinfo(n.p),o=octave(letter-st.letter),d=mod(letter-st.letter)+1;
 return {d,o,a:midi-st.midi-12*o-offsets[d-1],midi:midi+st.transpose}
}
function makePitch(st,d,o=0,a=defAlt(st,d)){
 if(!d)return 'R';let pos=st.letter+7*o+d-1,k=mod(pos),oct=octave(pos),alt=st.midi+o*12+offsets[d-1]+a-12*(oct+1)-offsets[k];
 check(altName(alt)!==undefined&&oct>=-1&&oct<=9,'该音超出可记范围');return letters[k]+altName(alt)+oct
}
const tone=m=>['C','D♭','D','E♭','E','F','G♭','G','A♭','A','B♭','B'][mod(m,12)]+(Math.floor(m/12)-1);
const spelled=p=>p.replaceAll('b','♭').replaceAll('#','♯');
function compact(n,st){if(!n)return '空';let {d,o,a}=number(st,n);return (d?(o===0?'中音 ':o>0?'高'.repeat(o)+'音 ':'低'.repeat(-o)+'音 ')+(a!==0||defAlt(st,d)?signs[a+2]??'':"")+d:'休止 0')}
const defaultScore=()=>({title:'未命名',part:'降 B 调单簧管一',anchor:'C4',label:'Bb',transpose:-2,signature:0,meter:'4/4',beat:'q',bpm:80,bars:[{id:1,notes:[]}]});
function text(v,n=120){return String(v??'').trim().slice(0,n)}
function normalize(input){
 const s=clone(input);check(s&&Array.isArray(s.bars)&&s.bars.length>0&&s.bars.length<=5000,'需要 1–5000 小节的单声部制谱数据');
 let total=0,first=s.bars[0].id??1;
 const pick=(o,keys)=>Object.fromEntries(keys.split(' ').filter(k=>Object.hasOwn(o,k)).map(k=>[k,o[k]]));
 const attrs=o=>{
   let r=pick(o,'anchor label signature meter bpm beat');
   for(const k of ['mark','text','ending'])if(o[k]!=null)r[k]=typeof o[k]==="number"&&k!=="text"?o[k]:text(o[k],64);
   for(const k of ['repeat_start','repeat_end','break_before','double'])if(o[k])r[k]=true;
   if(o.actual!=null){check(/^\d+(?:[./]\d+)?$/.test(o.actual)&&frac(o.actual)>0&&Number.isFinite(frac(o.actual)),'不完全小节长度无效');r.actual=o.actual}
   return r
 };
 check(Number.isInteger(first)&&first>=0&&Number.isInteger(s.transpose)&&Math.abs(s.transpose)<=48,'请检查小节编号和移调半音数');
 let out={title:text(s.title)||'未命名',part:text(s.part)||'单声部',transpose:s.transpose,...pick(s,'anchor label signature meter bpm beat')};
 if(typeof s.credit==='string'&&s.credit.trim())out.credit=s.credit.trim();
 if(s.play){check(Array.isArray(s.play)&&s.play.length<=50000&&s.play.every(Number.isInteger),'反复顺序格式错误');out.play=s.play.slice()}
 out.bars=s.bars.map((b,i)=>{
   check((b.id??first+i)===first+i,'小节号不连续，检查第 '+(first+i)+' 小节');let bar={id:first+i,...attrs(b)};
   if(b.rest===true){check(!b.notes?.length,'整休小节不应另含音符');bar.rest=true;return bar}
   let seq=typeof b.notes==='string'?b.notes.trim().split(/\s+/).filter(Boolean):b.notes;
   check(Array.isArray(seq)&&seq.length<=160,'第 '+bar.id+' 小节需提供音符，或密度过大');
   total+=seq.length;check(total<=50000,'文件过大，请分段导入');
   bar.notes=seq.map(v=>{
    if(typeof v==='string'){const [p,d]=v.split(':');v={p,d}}
    let n=pick(v,'p d');check(typeof n.p==='string'&&(n.p==='R'||pitchRE.test(n.p))&&typeof n.d==='string'&&durRE.test(n.d),'第 '+bar.id+' 小节含有无法识别的音符');
    for(const k of ['tie','accent','staccato','tenuto','acc'])if(v[k])n[k]=true;
    if(v.slur!==undefined){check(Number.isInteger(v.slur)&&v.slur>=2&&v.slur<=5000,'连奏长度无效');n.slur=v.slur}
    if(v.tuplet){check(Array.isArray(v.tuplet)&&v.tuplet.length===2&&v.tuplet.every(x=>Number.isInteger(x)&&x>0&&x<32)&&v.tuplet[0]>=2,'连音组格式错误');n.tuplet=v.tuplet}
    if(v.tr){check(typeof v.tr==='string'&&pitchRE.test(v.tr),'颤音辅助音不完整');n.tr=v.tr}
    if(v.dyn){check(dyns.includes(v.dyn),'无法识别力度 '+v.dyn);n.dyn=v.dyn}
    if(v.text)n.text=text(v.text,50);
    for(const key of ['trillSpan','wedgeSpan'])if(Number.isInteger(v[key])&&v[key]>0&&v[key]<=5000)n[key]=v[key];
    if(['crescendo','diminuendo'].includes(v.wedge))n.wedge=v.wedge;else delete n.wedgeSpan;
    return n
   });return bar
 });
 for(const b of [out,...out.bars]){
  for(const k of ['anchor','label','meter','beat'])if(b===out||k in b)check(typeof b[k]==='string'&&({anchor:pitchRE,label:/^[A-G][b#]?$/,meter:meterRE,beat:/^[xtseqhw]\.{0,2}$/})[k].test(b[k]),'检查 '+k+' 设置');
  if(b===out||'signature'in b)check(Number.isInteger(b.signature)&&Math.abs(b.signature)<=7,'调号须为 −7 至 7');
  if(b===out||'bpm'in b)check(Number.isFinite(b.bpm)&&b.bpm>=1&&b.bpm<=600,'速度须为 1 至 600');
 }
 return out
}
function beatText(n){
 const value=Number(n.toFixed(4));
 return Math.abs(n-value)>1e-7?(value===0?'不足 0.0001':'约 '+value):String(value)
}
// Keep a dismissal tied to the findings, not to the printed number.
function issueKey(list,st,c){
 return j([st.meter,st.beat,c.want,c.got,list.map(o=>[o.scope,o.i,o.msg])])
}
function audit(s,dismissed={}){
 const items=[],flat=[],states=effective(s),counts=[];
 const issue=(b,i,msg,scope='note')=>items.push({b,i,msg,scope});
 s.bars.forEach((bar,b)=>{
   const st=states[b],nominal=4*frac(st.meter),want=bar.actual?frac(bar.actual):nominal,beat=dur(st.beat);
   if(mod(st.midi+s.transpose-pinfo(st.label+'4').midi,12))issue(b,0,'中音 1 的记谱音与实音不符','bar');
   if(Math.abs(nominal/beat-Math.round(nominal/beat))>1e-6)issue(b,0,'拍号与节拍单位不相容','bar');
   if(bar.actual&&(bar.rest||want>nominal))issue(b,0,'实际长度与拍号或整休冲突','bar');
   const lengths=[];let t=bar.rest?nominal:0,left=0,factor=1,groupStart=0;
   if(bar.rest||!bar.notes?.length)flat.push({b,i:0,n:{p:'R',d:'rest'}});
   (bar.notes||[]).forEach((n,i)=>{
     flat.push({n,b,i});
     if(n.tuplet){if(left)issue(b,i,'连音组重叠');groupStart=i;left=n.tuplet[0];factor=n.tuplet[1]/left}
     if(left&&(n.d==='g'||dur(n.d)>=2))issue(b,i,'该连音组需单独处理');
     const length=dur(n.d)*(left?factor:1);lengths.push(length/beat);t+=length;if(left)left--;
     if(n.p==='R'){
       if(n.d==='g'||n.accent||n.tenuto||n.staccato||n.tr||n.acc||n.tie||n.slur)issue(b,i,'休止不能使用该奏法或连线');
     }else{
       try{let {d,o,a,midi}=number(st,n);
        if(midi<1||midi>127||Math.abs(a)>2||makePitch(st,d,o,a)!==n.p)issue(b,i,'音高或反算超出范围');
        if(n.tr&&(pinfo(n.tr).midi+s.transpose<=midi||pinfo(n.tr).midi+s.transpose>127))issue(b,i,'颤音辅助音须高于本音');
       }catch{issue(b,i,'音高反算异常')}
     }
   });
   if(left)issue(b,groupStart,'连音组未写完');
   if(Math.abs(t-want)>1e-6)issue(b,0,(t>want?'多 ':'少 ')+beatText(Math.abs(t-want)/beat)+' 拍','time');
   counts.push({got:t/beat,want:want/beat,lengths});
 });
 flat.forEach(({n,b,i},k)=>{
   let next=flat[k+1];if(n.tie&&(!next||n.p!==next.n.p||n.d==='g'||next.n.d==='g'))issue(b,i,'延音需要连接同一音高');
   if(n.slur&&(k+n.slur>flat.length||flat.slice(k,k+n.slur).some(f=>f.n.p==='R')))issue(b,i,'连奏跨度越界或经过休止');
   if(n.trillSpan&&k+n.trillSpan>flat.length)issue(b,i,'颤音波线超出曲尾');
   if(n.wedgeSpan&&k+n.wedgeSpan>flat.length)issue(b,i,'渐强或渐弱超出曲尾');
   if(n.d==='g'&&(!next||next.b!==b||next.n.p==='R'))issue(b,i,'倚音后缺少本小节主音')
 });
 const ids=new Set(s.bars.map(b=>b.id)),seq=new Set(s.play||[]);
 if(s.bars.some(b=>b.repeat_start||b.repeat_end||b.ending)&&(!s.play||s.play.length<=ids.size))issue(0,0,'有反复，请在曲目设置中填写演奏顺序','score');
 if(s.play&&(ids.size!==seq.size||s.play.some(x=>!ids.has(x))))issue(0,0,'演奏顺序与小节号不符','score');
 if(s.play)for(let k=0;k<s.play.length;k++){let b=s.play[k]-s.bars[0].id;if(s.bars[b]?.notes?.at(-1)?.tie&&s.play[k+1]!==s.play[k]+1)issue(b,s.bars[b].notes.length-1,'反复跳转处延音未接续')}
 const byBar=new Map();
 for(const o of items.sort((a,b)=>a.b-b.b||a.i-b.i)){
   if(!byBar.has(o.b))byBar.set(o.b,[]);
   byBar.get(o.b).push(o)
 }
 const ignored=new Map();
 for(const [b,group] of byBar){
   if(dismissed[b]&&dismissed[b]===issueKey(group,states[b],counts[b])){
     ignored.set(b,group);byBar.delete(b)
   }
 }
 return {items:ignored.size?items.filter(o=>!ignored.has(o.b)):items,counts,states,byBar,ignored}
}
function compareHeader(a,b){
 const diffs=[];
 for(const k of ['part','credit','anchor','transpose','meter','beat','bpm','signature','label','play'])if(j(a[k])!==j(b[k]))diffs.push({b:0,i:0,k,old:a[k],now:b[k]});
 const shift=b.bars[0].id-a.bars[0].id;
 if(shift)diffs.push({b:0,i:0,k:'首小节编号',old:a.bars[0].id,now:b.bars[0].id});
 return diffs
}
function compare(a,b){
 if(!a||!b)return [];
 const diffs=compareHeader(a,b),shift=b.bars[0].id-a.bars[0].id;
 const left=new Map(a.bars.map(m=>[m.id+shift,shift?{...m,id:m.id+shift}:m])),right=new Map(b.bars.map(b=>[b.id,b]));
 // Compare sounding meters. Restoring the meter after a one-bar edit is
 // only an encoding detail and must not count as a second change.
 const sameStartMeter=a.meter===b.meter;
 let meterA=a.meter,meterB=b.meter;
 const head=bar=>{
  const o={...bar};delete o.notes;delete o.break_before;if(sameStartMeter)delete o.meter;
  // XML stores labels as strings and can spell a pickup as a fraction.
  if(o.mark!=null)o.mark=String(o.mark);
  if(o.actual!=null)o.actual=frac(o.actual);
  return o
 };
 for(const id of new Set([...left.keys(),...right.keys()])){
   const x=left.get(id),y=right.get(id),index=clamp(id-b.bars[0].id,0,b.bars.length-1);
   meterA=x?.meter??meterA;meterB=y?.meter??meterB;
   if(!x||!y){diffs.push({b:index,i:0,k:'小节 '+id,old:x?'有':'无',now:y?'有':'无'});continue}
   if(sameStartMeter&&meterA!==meterB)diffs.push({b:index,i:0,k:'拍号',old:meterA,now:meterB});
   if(j(head(x))!==j(head(y)))diffs.push({b:index,i:0,k:'小节属性',old:head(x),now:head(y)});
   for(let i=0;i<Math.max(x.notes?.length||0,y.notes?.length||0);i++){
    const old=x.notes?.[i],now=y.notes?.[i];if(j(old)!==j(now))diffs.push({b:index,i,k:'音符',old,now})
   }
 }return diffs
}
