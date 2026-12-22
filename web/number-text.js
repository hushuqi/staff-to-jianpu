// Single-voice text notation. All pitches in the project are WRITTEN pitches.
// The import dialog and the parser must agree on where the music begins.
function numberTextHeading(str){
 const s=str.replace(/\r\n?/g,'\n')
  .replace(/[\u3000\u00a0]/g,' ')
  .replace(/[\uFF01-\uFF5E]/g,c=>String.fromCharCode(c.charCodeAt(0)-0xfee0))
  .replace(/[♭降]/g,'b').replace(/[♯升]/g,'#').replace(/♮|还原/g,'n')
  .replace(/𝄫/gu,'bb').replace(/𝄪/gu,'##')
  .replace(/[‘’′ʼ˙\u0307]/g,"'").replace(/[″“”"\u0308]/g,"''")
  .replace(/\u0323/g,',').replace(/\u0324/g,',,')
  .replace(/[\u0332\u0331]/g,'_').replace(/\u0333/g,'__')
  .replace(/[·・]/g,'.').replace(/[—–−]/g,'-')
  .replace(/[│┃丨]/g,'|').replace(/[‖║]/g,'||');
 let i=0;
 function space(){while(i<s.length&&/\s/.test(s[i]))i++}
 space();
 const key=/^1\s*=\s*([b#]?)([A-G])([b#]?)/.exec(s.slice(i));
 let changes='';
 if(key){
  i+=key[0].length;space();
  // In a key signature every degree has an accidental. (b7 1) is a slur.
  const list=/^\(\s*((?:bb|##|b|#)[1-7](?:[\s,、]*(?:bb|##|b|#)[1-7])*)\s*\)/.exec(s.slice(i));
  if(list){changes=list[1];i+=list[0].length;space()}
 }
 // A slash attached to the left digit followed by a space shortens that
 // note. Only an explicit 拍号 label can turn "4/ 4" into a meter.
 const m=/^(拍号[ \t]*:?[ \t]*)?([1-9]\d?)([ \t]*)\/([ \t]*)(\d+)(?=\s|\||$)/.exec(s.slice(i));
 let meter='',ambiguous='';
 if(m&&(m[1]||m[3]||!m[4])){
  const value=m[2]+'/'+m[5];
  const alone=/^[ \t]*(?:\n|$)/.test(s.slice(i+m[0].length));
  if(key||m[1]||alone){meter=value;i+=m[0].length;space()}
  else if(meterRE.test(value))ambiguous=value
 }
 return {s,key,changes,meter,ambiguous,start:i}
}
// A key in the heading checks the settings, never changes the instrument.
function parseNumberText(str,settings){
 check(typeof str==='string'&&str.length<=1000000,'简谱文本请分段导入，每次最多 100 万字符');
 const {s,key,changes,meter,ambiguous,start}=numberTextHeading(str);
 const st=effective({...settings,bars:[{}]})[0],bars=[],warnings=[];
 const sign={bb:-2,b:-1,n:0,'#':1,'##':2};
 let i=start,bar={id:1,notes:[]},total=0,slur=null,tie=null,last=null;
 const active=new Map();
 function fail(msg,at=i){
  const line=s.slice(0,at).split('\n').length;
  throw Error('第 '+line+' 行，第 '+bar.id+' 小节，'+msg)
 }
 function space(){while(i<s.length&&/\s/.test(s[i]))i++}
 check(i<s.length||key||meter,'请粘贴或选择含有音符的简谱文本');
 if(key){
  check(!key[1]||!key[3],'请检查谱头的升降记号');
  const label=key[2]+(key[1]||key[3]);
  check(label===st.label,'谱头为 1='+spelled(label)+'，当前设置为 1='+spelled(st.label)+'。请核对乐器和中音 1 后再导入');
  if(changes){
   const given=Array(8).fill(0);
   for(const [,a,d] of changes.matchAll(/(bb|##|b|#)([1-7])/g)){
    check(!given[d],'谱头中的第 '+d+' 级有重复变音记号');
    given[d]=sign[a]
   }
   for(let d=1;d<=7;d++)check(given[d]===defAlt(st,d),'谱头括号内的变音级数与当前设置不一致，请核对记谱音和五线谱调号');
  }
 }else if(/^1\s*=/.test(s.slice(i)))fail('无法读出调名，请写成 1=C 或 1=♭B');
 if(ambiguous)fail('开头的 '+ambiguous+' 可能是拍号，也可能是两个音。请将拍号单独写一行，或把减时线写成 _');
 if(meter){
  check(meterRE.test(meter),'无法识别拍号 '+meter+'，请核对谱头。如果是减时线，可用 _ 代替 /');
  check(meter===st.meter,'谱头拍号为 '+meter+'，当前设置为 '+st.meter+'。请核对后再导入。如果是减时线，可用 _ 代替 /')
 }
 const lengths=[];
 for(const base of 'whqestx')for(let n=3;n>=0;n--){
  const d=base+'.'.repeat(n);lengths.push({d,t:dur(d)})
 }
 function finish(){
  if(!bar.notes.length)return;
  bars.push(bar);bar={id:bars.length+1,notes:[]};active.clear()
 }
 function readNote(){
  const start=i;
  let acc;
  if(/[#bn]/.test(s[i])){
   let a=s[i++];if(a!=='n'&&s[i]===a)a+=s[i++];
   acc=sign[a];space()
  }
  if(!/[0-7]/.test(s[i]||''))fail('升降或还原记号后请填写 1 至 7 的音级',start);
  const degree=+s[i++];
  let oct=0,cuts=0,dots=0,extra=0;
  while(i<s.length&&/['.,/_]/.test(s[i])){
   const c=s[i++];
   if(c==='.')dots++;
   else if(c==='/'||c==='_')cuts++;
   else{
    const delta=c==="'"?1:-1;
    if(oct*delta<0)fail('同一音不能同时升高和降低八度',start);
    oct+=delta
   }
  }
  if(cuts>4||dots>3)fail('每个音最多 4 条减时线、3 个附点',start);
  if(!degree&&(oct||acc!==undefined))fail('休止符 0 不可加八度或变音记号',start);
  if(!degree&&slur)fail('连奏线不能经过休止符，请调整圆括号',start);
  space();
  while(s[i]==='-'){i++;extra++;space()}
  const pos=degree+7*oct;
  if(acc!==undefined)active.set(pos,acc);
  // An accidental on a tied note lasts to the tie end across a barline.
  const alt=acc??(tie?.pos===pos?tie.alt:active.get(pos))??(degree?defAlt(st,degree):0);
  let p;
  try{p=makePitch(st,degree,oct,alt)}catch{fail('该音超出可记范围，请检查八度和变音记号',start)}
  if(tie&&tie.p!==p)fail('延音线 ~ 两端须为同一音高。连奏请用圆括号',start);
  tie=null;
  // Split unusual durations into tied notes, keeping exact binary durations.
  let left=dur('qestx'[cuts]+'.'.repeat(dots))+extra,first=true;
  while(left>0){
   if(bar.id>5000||total>=50000)fail('每次最多导入 5000 小节、50000 个音，请分段导入',start);
   if(bar.notes.length>=160)fail('本小节超过 160 个音，请用 | 划分小节',start);
   const part=lengths.find(v=>v.t<=left);
   if(!part)fail('无法表示该时值，请将长音分开并用 ~ 连接',start);
   left-=part.t;
   const n={p,d:part.d};
   if(first&&acc!==undefined)n.acc=true;
   if(left>0&&degree)n.tie=true;
   if(slur&&first){slur.first??=n;slur.count++}
   bar.notes.push(n);total++;last={n,p,pos,alt};first=false
  }
 }
 while(i<s.length){
  const c=s[i];
  if(c==='|'){
   finish();i++;
   if(s[i]==='|'){bar.double=true;i++}
   // A line can have enclosing bars, e.g. "| 1234 |\n| 5670 |".
   const end=i;
   space();
   if(s[i]==='|'&&bars.length&&s.slice(end,i).includes('\n')){
    bar.break_before=true;i++;space()
   }
   if(s[i]==='|')fail('连续空小节请用 0 写明休止时值');
  }else if(c==='('){
   if(slur)fail('暂不支持嵌套连奏，请分开标记');
   slur={index:total,count:0};i++
  }else if(c===')'){
   if(!slur||slur.count<2)fail('请用成对圆括号连接至少两个音');
   if(total-slur.index>5000)fail('连奏跨度超过 5000 个音');
   slur.first.slur=total-slur.index;slur=null;i++
  }else if(c==='~'){
   if(!bar.notes.length||!last||last.p==='R'||tie)fail('请将延音线 ~ 写在前一个音后面');
   last.n.tie=true;tie=last;i++
  }else if(/[0-7#bn]/.test(c))readNote();
  else if(c==='-')fail('延长线须放在本小节的音后。跨小节请用 1~ | 1 这样的写法');
  else if(/['.,/_]/.test(c))fail('请把八度、附点或减时线紧贴在数字后面');
  else fail('不支持字符“'+String.fromCodePoint(s.codePointAt(i))+'”。请只输入简谱，曲名、署名和其他标记请另行设置');
  space()
 }
 if(slur)fail('缺少连奏结束标记 )');
 if(tie)fail('延音线 ~ 后还需要一个同音高的音');
 finish();
 check(total>0,'没有读到音符，请输入 0 至 7 的简谱数字');
 const expected=4*frac(st.meter),uneven=bars.filter(b=>b.notes.reduce((t,n)=>t+dur(n.d),0)!==expected);
 if(uneven.length)warnings.push('第 '+uneven.slice(0,6).map(b=>b.id).join('、')+(uneven.length>6?' 等 '+uneven.length+' 个':'')+' 小节时值与 '+st.meter+' 不符。请核对弱起、减时线和小节线 |');
 return {bars,warnings}
}
