/* Local MusicXML reader for a single written melodic part. No external DTD,
   network lookup, or extraction to the filesystem. */
(function(){
'use strict';
const MB=1024*1024, tags={whole:'w',half:'h',quarter:'q',eighth:'e','16th':'s','32nd':'t','64th':'x'};
const duration=d=>4/2**'whqestx'.indexOf(d[0])*(2-2**(1-d.length));
const elements=n=>Array.from(n?.children||[]), kids=(n,k)=>elements(n).filter(x=>x.localName===k);
const child=(n,k)=>elements(n).find(x=>x.localName===k), text=(n,k)=>child(n,k)?.textContent.trim()||'';
const all=(n,k)=>Array.from(n.getElementsByTagNameNS('*',k));
const need=(ok,msg)=>{if(!ok)throw Error(msg)};
const integer=(n,lo,hi)=>Number.isInteger(n)&&n>=lo&&n<=hi;
const eq=(a,b)=>Math.abs(a-b)<1e-6;
function doc(bytes){
 const bom=bytes[0]===255&&bytes[1]===254?'utf-16le':bytes[0]===254&&bytes[1]===255?'utf-16be':'utf-8';
 const str=new TextDecoder(bom).decode(bytes);
 need(!/<!ENTITY\b/i.test(str),'不支持含自定义 XML 实体的文件');
 const d=new DOMParser().parseFromString(str,'application/xml');
 need(d.documentElement&&d.documentElement.localName!=='parsererror'&&!d.getElementsByTagName('parsererror').length,'XML 格式错误，请导出标准 MusicXML');
 return d.documentElement;
}
async function unzip(bytes){
 const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),short=i=>v.getUint16(i,true),long=i=>v.getUint32(i,true);
 let end=bytes.length-22;
 while(end>=Math.max(0,bytes.length-65557)&&long(end)!==0x06054b50)end--;
 need(end>=0&&long(end)===0x06054b50,'MXL 压缩目录不完整');
 const names=new Map(),decode=new TextDecoder(),count=short(end+10);
 need(count>0&&count<=4096,'MXL 内容过多或没有乐谱');
 let h=long(end+16);
 for(let i=0;i<count;i++){
   need(h+46<=end&&long(h)===0x02014b50,'无效的 MXL 文件目录');
   const name=decode.decode(bytes.subarray(h+46,h+46+short(h+28)));
   names.set(name,h);
   h+=46+short(h+28)+short(h+30)+short(h+32);
 }
 async function load(name){
   const pos=names.get(name);
   need(pos!==undefined,'MXL 未找到 '+name);
   const size=long(pos+24),packed=long(pos+20),a=long(pos+42),codec=short(pos+10);
   need(size<=24*MB&&packed<=32*MB&&!(short(pos+8)&1)&&a+30<=end&&long(a)===0x04034b50,'MXL 已加密、过大或不完整');
   const start=a+30+short(a+26)+short(a+28);
   need(start+packed<=end,'MXL 数据不完整');
   const data=bytes.subarray(start,start+packed);
   let out;
   if(codec===0){need(data.length===size,'MXL 原始长度异常');out=data;}
   else{
     need(codec===8&&window.DecompressionStream,'请在新版浏览器打开，或解压后直接导入 .musicxml 文件');
     let reader;
     try{reader=new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader()}
     catch{throw Error('浏览器无法读取此 MXL，请改用未压缩的 .musicxml 文件')}
     out=new Uint8Array(size);let offset=0;
     for(;;){
       const {value,done}=await reader.read();if(done)break;
       if(offset+value.length>size){await reader.cancel();throw Error('MXL 解压长度异常')}
       out.set(value,offset);offset+=value.length;
     }
     need(offset===size,'MXL 数据被截断');
   }
   let crc=-1;
   for(const c of out){crc^=c;for(let j=0;j<8;j++)crc=(crc>>>1)^((crc&1)?0xedb88320:0)}
   need((~crc>>>0)===long(pos+16),'MXL 内容校验失败，请重新导出');
   return doc(out);
 }
 if(names.has('META-INF/container.xml')){
    const info=await load('META-INF/container.xml'),root=all(info,'rootfile')[0]?.getAttribute('full-path');
    need(root&&root!=='META-INF/container.xml','MXL 缺少主乐谱路径');
    return load(root);
 }
 const fallback=[...names.keys()].filter(k=>!/^(META-INF|__MACOSX)\//.test(k)&&/\.(?:musicxml|xml)$/i.test(k));
 need(fallback.length===1,'请解压 MXL 后选取单独的 MusicXML 乐谱');
 return load(fallback[0]);
}
function pitch(n,where){
 if(child(n,'rest'))return 'R';
 const p=child(n,'pitch'),name=text(p,'step'),a=Number(text(p,'alter')||0),oct=Number(text(p,'octave'));
 need(p&&/^[CDEFGAB]$/.test(name)&&text(p,'octave')&&integer(oct,-1,9)&&integer(a,-2,2),where+'存在非确定音高、微分音或未知音名，请转为普通单声部谱');
 return name+['bb','b','','#','##'][a+2]+oct;
}
function timecode(n,dotted,where){
 const code=tags[n];need(typeof code==='string'&&dotted<=3,where+'不支持 '+n+' 时值或过多附点，请拆记后再导入');
 return code+'.'.repeat(dotted);
}
function playOrder(bars,times,warn){
 if(!bars.some(b=>b.repeat_start||b.repeat_end||b.ending))return;
 let origin=0,open=false,hadEnd=false;
 const sequence=[];
 for(let j=0;j<bars.length;j++){
   const b=bars[j];
   if(b.repeat_start){
     if(open){warn('嵌套反复需手工设置完整演奏顺序');return}
     origin=j;open=true;
   }
   sequence.push(b.id);
   if(b.ending&&!/^([12])\.$/.test(b.ending)){warn('复杂跳房子需手工填写演奏顺序');return}
   if(b.repeat_end){
     const n=times.get(b.id)??2;
     const first=bars.findIndex((x,i)=>i>=origin&&i<=j&&x.ending==='1.');
     if(!integer(n,2,12)||(first>=0&&(n!==2||first===origin))){warn('请在曲目设置核对反复次数及跳房子');return}
     const end=first>=0?first:j+1;
     for(let pass=1;pass<n;pass++)for(let k=origin;k<end;k++)sequence.push(bars[k].id);
     open=false;origin=j+1;hadEnd=true;
   }
 }
 if(open||!hadEnd){warn('反复位置不完整，请在曲目设置中填写演奏顺序');return}
 warn('已按常见反复展开，须核对演奏顺序与第几遍跳房子');
 return sequence;
}
// MusicXML creator roles do not distinguish 编配 from 编曲. Retain the
// printed byline only while the standard creator entries still agree.
function creators(raw){
 const result=[];
 for(const credit of (raw||'').split(/[\n\r\u3000]+/).map(v=>v.trim()).filter(Boolean)){
   const prefix=credit.match(/^(作曲|作词|编配|编曲|改编)[：:\s]+(.+)$/);
   const suffix=credit.match(/^(.+?)(作曲|作词|编配|编曲|改编|曲|词)$/);
   const role=prefix?.[1]||suffix?.[2],name=prefix?.[2]||suffix?.[1]||credit;
   const type=role?(/^(作)?曲$/.test(role)?'composer':/词$/.test(role)?'lyricist':'arranger'):'';
   result.push([type,name])
 }
 return result
}
// MusicXML can describe the same authors twice: in identification metadata
// and as positioned words in the printed heading. Reconcile both sources.
function authors(root,title,parts){
 const clean=s=>String(s||'').replace(/[\u200b\ufeff]/g,'').replace(/\s+/g,' ').trim();
 const key=s=>clean(s).normalize('NFKC').toLowerCase().replace(/[\s.·《》〈〉“”]/g,'');
 const aliases=new Map(),priority=new Map();
 function role(name,forms){
   priority.set(name,priority.size);
   for(const s of [name,...forms.split('|')])aliases.set(key(s),name);
 }
 role('作曲','composer|composed by|music by|music|曲作者|作曲家|谱曲|譜曲|曲');
 role('作词','lyricist|lyrics by|lyrics|words by|words|text by|text|词作者|詞作者|作詞|词|詞');
 role('编曲','arranger|arranged by|arr by|arr|arrangement|編曲');
 role('编配','编配者|編配|編配者');
 role('改编','adapter|adaptation|adapted by|改編');
 role('配器','orchestrator|orchestration|orchestrated by');
 role('翻译','translator|translated by|translation|翻譯|译者|譯者|译|譯');
 role('译词','譯詞');role('译配','譯配');role('填词','填詞');
 role('剧本','librettist|libretto|libretto by');role('诗词','poet|poem by|詩詞');
 role('编订','editor|edited by|編訂');role('制谱','engraver|typesetter|engraved by|製譜|制譜|打谱|打譜');
 role('记谱','記譜');role('校谱','校譜');role('演唱','singer|vocalist');role('演奏','performer|artist');
 role('抄谱','copyist|抄譜');role('转谱','transcriber|transcribed by|轉譜|扒譜|扒谱');
 role('作者','author|creator|writer|written by|other|by');
 for(const label of ['词曲','詞曲','词曲作者','詞曲作者','作词作曲','作詞作曲','词/曲','詞/曲','词、曲','詞、曲','作词、作曲','作曲、作词',
                     'music and lyrics by','words and music by','music & lyrics by','words & music by'])
   aliases.set(key(label),'作曲、作词');
 const credits=kids(root,'credit'),ignored=new Set([title,text(child(root,'work'),'work-title'),text(root,'movement-title'),...parts].map(key));
 const notAuthor=/^(?:title|subtitle|dedication|rights|copyright|partname|pagenumber|page|header|footer|movementtitle|标题|副标题|版权)$/i;
 for(const c of credits)if(kids(c,'credit-type').some(t=>notAuthor.test(key(t.textContent)))){
   for(const w of kids(c,'credit-words'))ignored.add(key(w.textContent));
 }
 const people=new Map();
 const placeholder=/^(?:composername|lyricistname|authorname|yourname|unknown(?:composer|author)?|anonymous|untitled|title|null|n\/a|未知|姓名|作曲者姓名|不详|无名氏|佚名|未署名|未填写|musescore|sibelius|finale|dorico|lilypond)$/i;
 function add(name,roles){
   for(const item of name.split(/[、;；]/)){
     const value=clean(item).replace(/^[：:,，/|\s]+|[：:,，/|\s]+$/g,'').replace(/(\p{Script=Han}) (?=\p{Script=Han})/gu,'$1');
     const k=key(value).replace(/\(\d{4}[-–—]\d{0,4}\)$/,'');
     if(!k||ignored.has(k)||aliases.has(k)||placeholder.test(k)||/^[\d\-–—]+$/.test(k)||/©|copyright|版权所有|版權所有|https?:\/\//i.test(value))continue;
     if(!people.has(k))people.set(k,{name:value,roles:new Set()});
     const entry=people.get(k);
     for(const r of roles)if(r)entry.roles.add(r);
   }
 }
 const cn='作词、作曲|作曲、作词|作词作曲|作詞作曲|[词詞]曲作者|[词詞][、/]?曲|曲作者|[词詞]作者|[谱譜]曲|作曲家|作曲|作[词詞]|[编編][曲配訂订]|改[编編]|配器|翻[译譯]|[译譯][词詞配者]|填[词詞]|[制製打记記抄扒校][谱譜]|作者|[词詞曲译譯]';
 const en='(?:music (?:and|&) lyrics|words (?:and|&) music|music|lyrics|words|text|written|composed|arranged|arr\\.?|adapted|translated|orchestrated|libretto|transcribed|edited|engraved) by|composer|lyricist|arranger|translator|author|creator|librettist|arr\\.?';
 const prefix=new RegExp('^('+cn+'|'+en+'|by|(?:music|lyrics|words|text)(?=\\s*[:：]))(?:\\s*[:：/＝=]\\s*|\\s+)(.+)$','iu');
 const compact=new RegExp('^('+cn.slice(0,cn.lastIndexOf('|'))+')(\\p{Script=Han}{2,5})$','u');
 const suffix=new RegExp('^(.+?)\\s*[(（]?('+cn+')[）)]?$','u');
 const boundary=new RegExp('[\\s,，/|]+(?=(?:'+cn+'|'+en+')(?:\\s*[:：]|\\s+\\S))','iu');
 function readLine(raw,defaults){
   const line=clean(raw).replace(/(作|[编編]|[译譯]) (?=[词詞曲配])/g,'$1');
   const k=key(line);
   if(!line||ignored.has(k)||aliases.has(k)||placeholder.test(k)||/^(?:©|copyright\b|版权所有|版權所有)/i.test(line))return;
   const match=prefix.exec(line)||compact.exec(line);
   if(match){
     const r=aliases.get(key(match[1]));
     if(r){
       const fields=match[2].split(boundary);
       add(fields.shift(),r.split('、'));
       for(const f of fields)readLine(f,defaults);
       return;
     }
   }
   // Printed Chinese names sometimes precede the role, without punctuation.
   // Do not turn movement names such as "进行曲" into fictitious people.
   const pieces=line.split(/[\s,，]+/);
   if(pieces.length>1&&pieces.every(w=>suffix.test(w)&&!aliases.has(key(w)))){
     for(const f of pieces)readLine(f,defaults);
     return;
   }
   const parens=/^(.+?)\s*[(（]([^()（）]+)[）)]$/.exec(line);
   if(parens&&aliases.has(key(parens[2]))){add(parens[1],aliases.get(key(parens[2])).split('、'));return}
   const end=suffix.exec(line);
   if(end&&end[2]!=='作者'&&(!/^(?:词|詞|曲|译|譯)$/.test(end[2])||
       /[\s（(][词詞曲译譯][）)]?$/.test(line)||
       (/^\p{Script=Han}{2,4}$/u.test(end[1])&&!/(?:进行|行進|舞|奏|歌|乐|樂|序|小夜|交响|交響|练习|練習|变奏|變奏|主题|主題|插|民|狂想|幻想|组|組|圆舞|圓舞)曲$/.test(line)))){
     const r=aliases.get(key(end[2]));
     if(r){add(end[1],r.split('、'));return}
   }
   if(defaults.length)add(line,defaults);
 }
 const lines=(raw,defaults)=>raw.split(/[\n\r;；|]+/).forEach(s=>readLine(s,defaults));
 for(const node of kids(child(root,'identification'),'creator')){
   const type=clean(node.getAttribute('type'));
   if(notAuthor.test(key(type)))continue;
   const known=aliases.get(key(type));
   lines(node.textContent,known?known.split('、'):[type||'作者']);
 }
 for(const c of credits){
   const types=kids(c,'credit-type').map(n=>key(n.textContent));
   if(types.some(t=>notAuthor.test(t)))continue;
   const roles=types.flatMap(t=>aliases.get(t)?.split('、')||[]);
   const words=[];
   for(const w of kids(c,'credit-words')){
     const raw=w.textContent,word=raw.trim();
     if(!word)continue;
     const prev=words.at(-1),y=w.getAttribute('default-y');
     if(prev&&(!y||!prev.y||prev.y===y)&&!prefix.test(word)&&!aliases.has(key(word))&&
        (/\s$/.test(prev.raw)||/^\s/.test(raw)||/^\p{Script=Han}$/u.test(word))){
       prev.raw+=raw;
     }else words.push({raw,y});
   }
   for(let i=0;i<words.length;i++){
     let s=words[i].raw.trim();
     // A change of typeface can put the label and name in separate nodes.
     if(words[i+1]&&(aliases.has(key(s.replace(/[：:]$/,'')))||aliases.has(key(words[i+1].raw))))s+=' '+words[++i].raw;
     lines(s,roles);
   }
 }
 const groups=new Map(),order=r=>priority.get(r)??priority.size;
 for(const {name,roles} of people.values()){
   if(roles.size>1)roles.delete('作者');
   if(roles.has('编配'))roles.delete('编曲');
   const tag=[...roles].sort((a,b)=>order(a)-order(b)).join('、');
   if(!groups.has(tag))groups.set(tag,[]);
   groups.get(tag).push(name);
 }
 return [...groups].sort(([a],[b])=>order(a.split('、')[0])-order(b.split('、')[0]))
   .map(([tag,names])=>tag+' '+names.join('、')).join('　');
}
async function parse(file,selectPart){
 need(file.size>0&&file.size<=32*MB,'请选择不超过 32 MB 的 MusicXML 乐谱');
 const bytes=new Uint8Array(await file.arrayBuffer());
 const root=bytes[0]===80&&bytes[1]===75?await unzip(bytes):doc(bytes);
 need(root.localName==='score-partwise','请从制谱软件导出按声部排列的 MusicXML（score-partwise）');
 const parts=kids(root,'part'),list=kids(child(root,'part-list'),'score-part');
 need(parts.length>0,'MusicXML 中没有声部');
 const names=parts.map((p,i)=>text(list.find(x=>x.getAttribute('id')===p.getAttribute('id')),'part-name')||'声部 '+(i+1));
 const which=parts.length>1?await selectPart(names):0;
 need(integer(which,0,parts.length-1),'已取消声部选择');
 const measures=kids(parts[which],'measure'),warnings=new Set(),warn=s=>warnings.add(s);
 need(measures.length&&measures.length<=5000,'请选择 1 到 5000 小节的单声部');
 const score={title:text(child(root,'work'),'work-title')||text(root,'movement-title')||file.name.replace(/\.[^.]+$/,''),
    part:names[which],anchor:'C4',transpose:0,label:'C',signature:0,meter:'4/4',beat:'q',bpm:80,bars:[]};
 const identification=child(root,'identification');
 const rawCredit=kids(child(identification,'miscellaneous'),'miscellaneous-field')
  .find(f=>f.getAttribute('name')==='jianpu-credit')?.textContent.trim();
 const listed=kids(identification,'creator').map(c=>[c.getAttribute('type')||'',c.textContent.trim()]);
 const keepByline=rawCredit&&listed.length&&!kids(root,'credit').length&&JSON.stringify(creators(rawCredit))===JSON.stringify(listed);
 const credit=keepByline?rawCredit:authors(root,score.title,names);
 if(credit)score.credit=credit;
 let state={...score},div=0,pendingDyn,slurs=new Map(),flat=[],times=new Map(),knownPitch=false,knownMeter=false,knownTempo=false,knownKey=false;
 const hairpins=new Map(),waves=new Map();
 let nextDouble=false;
 // Wedge directions sit between notes. Wavy lines belong to a note,
 // so the stop note itself counts towards the length of a trill.
 function span(node,table,where){
   const id=node.getAttribute('number')||'1',kind=node.getAttribute('type'),wave=table===waves;
   const name=wave?'颤音波线':'渐强渐弱';
   const problem=()=>warn(where+name+'的起止位置不明确，请对照原谱补记');
   if(kind==='continue')return;
   if(kind==='stop'){
     const start=table.get(id);table.delete(id);
     if(!start)return problem();
     const n=flat[start.index],length=flat.length-start.index;
     if(!n?.d||length<1||length>5000)return problem();
     if(wave){
       if(n.p==='R'||!n.trillSpan||n.trillSpan>1)return problem();
       n.trillSpan=length
     }else{
       if(n.wedge)return problem();
       n.wedge=start.kind;n.wedgeSpan=length
     }
   }else if(wave?kind==='start':['crescendo','diminuendo'].includes(kind)){
     if(table.has(id))problem();
     table.set(id,{kind,index:flat.length-(wave?1:0)})
   }else problem()
 }
 function addWords(obj,words,limit,where){
   const value=[obj.text,words].filter(Boolean).join(' ');
   if(value.length>limit)warn(where+'演奏文字过长，请对照原谱核对全文');
   if(value)obj.text=value.slice(0,limit)
 }
 let next=Number(measures[0].getAttribute('number')||1);if(!integer(next,0,999999))next=1;
 const poly='包含和弦、多个谱表、重叠声部或跳进时间，请先拆成单声部并补全休止后导入';
 for(let index=0;index<measures.length;index++){
   const m=measures[index],raw=m.getAttribute('number')||String(next),where='第 '+raw+' 小节';
   const b={id:next,notes:[]};
   if(nextDouble){b.double=true;nextDouble=false}
   let pendingWords='';
   const activeAccidentals=new Map();
   let elapsed=0,left=0,ratio=1,measureRest=false;
   const set=(k,v)=>{if(state[k]===v)return;state[k]=v;if(index===0)score[k]=v;else b[k]=v;};
   const tempo=(unit,bpm)=>{
     need(bpm>0&&Number.isFinite(bpm),where+'速度异常');
     if(elapsed){warn(where+'有小节中途变速，请另行处理');return}
     set('bpm',bpm);set('beat',unit);knownTempo=true;
   };
   for(const node of elements(m)){
     const tag=node.localName;
     if(tag==='backup'||tag==='forward')throw Error(where+poly);
     if(tag==='attributes'){
       if(text(node,'divisions'))div=Number(text(node,'divisions'));
       need(Number(text(node,'staves')||1)===1,where+poly);
       const key=child(node,'key'),time=child(node,'time'),tr=child(node,'transpose');
       need(!elapsed||!(key||time||tr),where+'有小节中途调拍变化，请先按变更位置拆分');
       if(key){const k=Number(text(key,'fifths'));need(text(key,'fifths')&&integer(k,-7,7),where+'非常规调号，请先拆分或另行校对');knownKey=true;set('signature',k)}
       if(time){
         const u=text(time,'beats'),v=text(time,'beat-type');
         need(kids(time,'beats').length===1&&/^[1-9]\d?$/.test(u)&&/^(1|2|4|8|16|32)$/.test(v),where+'混合拍或散拍需按分组另行处理');
         set('meter',u+'/'+v);knownMeter=true;
       }
       if(tr){
          const shift=Number(text(tr,'chromatic'))+12*Number(text(tr,'octave-change')||0);
          need(!child(tr,'double')&&text(tr,'chromatic')&&integer(shift,-48,48),where+'移调关系不明');
          need(!index||shift===score.transpose,where+'换乐器或移调变化，请分段导入');
          score.transpose=shift;knownPitch=true;score.label=['C','Db','D','Eb','E','F','Gb','G','Ab','A','Bb','B'][(shift+48)%12];
       }
     }else if(tag==='direction'||tag==='sound'){
       const dyn=all(node,'dynamics')[0],mark=all(node,'rehearsal')[0],sound=tag==='sound'?node:child(node,'sound'),met=all(node,'metronome')[0];
       const shifted=Number(text(node,'offset')||0)!==0;
       if(shifted)warn(where+'有偏移的演奏提示，请核对所在拍位');
       if(mark)b.mark=mark.textContent.trim();
       if(dyn)pendingDyn=elements(dyn)[0]?.localName;
       if(met&&text(met,'beat-unit')&&Number(text(met,'per-minute'))){
          tempo(timecode(text(met,'beat-unit'),kids(met,'beat-unit-dot').length,where),Number(text(met,'per-minute')));
       }else if(sound?.getAttribute('tempo'))tempo('q',Number(sound.getAttribute('tempo')));
       else if(met)warn(where+'速度单位需另核');
       if(['dacapo','dalsegno','tocoda','fine','segno','coda'].some(k=>sound?.hasAttribute(k))||all(node,'segno').length||all(node,'coda').length)
         warn('存在 D.C.、D.S. 或 Coda 等跳转，请核实演奏顺序后再试听');
       if(!shifted){
         const words=all(node,'words').map(w=>w.textContent.trim()).filter(Boolean).join(' ');
         if(words){
           if(!b.notes.length&&!measureRest)addWords(b,words,64,where);
           else pendingWords=[pendingWords,words].filter(Boolean).join(' ')
         }
         for(const wedge of all(node,'wedge'))span(wedge,hairpins,where)
       }
       if(all(node,'octave-shift').length)warn('原谱有八度线，需另行核对并补记');
     }else if(tag==='print'){
       if(index&&(node.getAttribute('new-system')==='yes'||node.getAttribute('new-page')==='yes'))b.break_before=true;
     }else if(tag==='barline'){
       const rep=child(node,'repeat'),ending=child(node,'ending');
       if(text(node,'bar-style')==='light-light'){
         if(node.getAttribute('location')==='left')b.double=true;
         else if(node.getAttribute('location')==='middle')warn(where+'小节中间的双线需单独复核');
         else nextDouble=true
       }
       if(rep?.getAttribute('direction')==='forward')b.repeat_start=true;
       if(rep?.getAttribute('direction')==='backward'){b.repeat_end=true;times.set(b.id,Number(rep.getAttribute('times')||2))}
       if(ending?.getAttribute('type')==='start')b.ending=(ending.getAttribute('number')||'?').replace(/\.$/,'')+'.';
     }else if(tag==='note'){
       need(!child(node,'chord')&&!measureRest,where+poly);
       const rest=child(node,'rest'),grace=child(node,'grace'),type=text(node,'type'),tm=child(node,'time-modification');
       const n={p:pitch(node,where)},ticks=Number(text(node,'duration')),len=ticks/div;
       need(grace||Number.isFinite(len)&&len>0,where+'缺少时值或 divisions 信息');
       const [u,v]=state.meter.split('/').map(Number),nominal=4*u/v;
       if(rest&&(rest.getAttribute('measure')==='yes'||(!type&&eq(len,nominal)&&kids(m,'note').length===1))&&eq(len,nominal)){
         need(!b.notes.length,where+poly);measureRest=true;b.rest=true;elapsed=nominal;flat.push({p:'R'});
         if(pendingDyn){warn(where+'整小节休止处的力度请核对');pendingDyn=null}
         continue;
       }
       if(grace)n.d='g';
       else{
         if(tm){
           const a=Number(text(tm,'actual-notes')),r=Number(text(tm,'normal-notes'));
           need(integer(a,2,31)&&integer(r,1,31),where+'连音组参数有误');
           if(!left){n.tuplet=[a,r];left=a;ratio=r/a}
           need(eq(ratio,r/a),where+'嵌套连音组需单独处理');
         }
         const factor=left?ratio:1;
         n.d=type?timecode(type,kids(node,'dot').length,where):Object.values(tags).flatMap(k=>[k,k+'.',k+'..',k+'...']).find(d=>eq(duration(d)*factor,len));
         need(n.d&&eq(duration(n.d)*factor,len),where+'时值与 divisions 不符或含特殊节奏，请核对后拆记');
         if(left)left--;elapsed+=len;
       }
       if(pendingDyn){
         if(['ppp','pp','p','mp','mf','f','ff','fff','sf','sfz'].includes(pendingDyn))n.dyn=pendingDyn;
         else warn('个别力度标记需另行补记');
         pendingDyn=null;
       }
       if(pendingWords){addWords(n,pendingWords,50,where);pendingWords=''}
       // Required accidentals already follow from pitch. Only force a
       // reminder when the sign would otherwise be omitted, or is marked
       // cautionary. Track the written octave, including across a tie.
       if(n.p!=='R'){
         const printed=child(node,'accidental'),pitchNode=child(node,'pitch');
         const step=text(pitchNode,'step'),pos=step+text(pitchNode,'octave'),alt=Number(text(pitchNode,'alter')||0);
         const key=(state.signature>0?'FCGDAEB':'BEADGCF').slice(0,Math.abs(state.signature));
         const previous=activeAccidentals.get(pos)??(key.includes(step)?Math.sign(state.signature):0);
         const tied=flat.at(-1)?.tie&&flat.at(-1)?.p===n.p;
         if(printed&&(tied||alt===previous||['cautionary','editorial','parentheses','bracket'].some(k=>printed.getAttribute(k)==='yes')))n.acc=true;
         if(!tied||n.acc)activeAccidentals.set(pos,alt)
       }
       if([...kids(node,'tie'),...all(node,'tied')].some(t=>['start','continue'].includes(t.getAttribute('type'))))n.tie=true;
       for(const a of all(node,'articulations').flatMap(elements)){
         if(['accent','staccato','tenuto'].includes(a.localName))n[a.localName]=true;
         else warn('有特殊奏法需另行补记');
       }
       const ornaments=all(node,'ornaments').flatMap(elements);
       if(n.p!=='R'&&ornaments.some(o=>o.localName==='trill-mark'))n.trillSpan=1;
       if(ornaments.some(o=>!['trill-mark','wavy-line'].includes(o.localName)||n.p==='R')||all(node,'fermata').length||all(node,'technical').length)
         warn('有装饰音、辅助音、延长号或特殊技巧需另行补记');
       for(const sl of all(node,'slur')){
         const id=sl.getAttribute('number')||'1',kind=sl.getAttribute('type');
         if(kind==='start'){if(slurs.has(id))warn('重叠连奏需复核');slurs.set(id,flat.length)}
         if(kind==='stop'){
           const a=slurs.get(id);
           if(a!=null&&a<flat.length&&!flat[a].slur)flat[a].slur=flat.length-a+1;
           else warn('原谱有未匹配的连奏线，请复核');
           slurs.delete(id);
         }
       }
       b.notes.push(n);flat.push(n);need(flat.length<=50000,'音符数过多，请分段导入');
       for(const o of ornaments)if(o.localName==='wavy-line')span(o,waves,where);
     }else if(!['harmony','figured-bass','bookmark','link','grouping'].includes(tag))warn('遇到未知小节标记 '+tag+'，请核对原文件');
   }
   need(!left,where+'有跨小节或未结束的连音组，请单独处理');
   if(pendingWords)warn(where+'末尾的文字提示需按原谱补记');
   if(b.rest)delete b.notes;
   need(b.rest||b.notes.length,where+'为空，请先明确实际休止长度');
   const [u,v]=state.meter.split('/').map(Number),nominal=4*u/v;
   if(elapsed>0&&elapsed<nominal-1e-6&&(index===0||index===measures.length-1||m.getAttribute('implicit')==='yes')){
      const q=Math.round(elapsed*div);
      if(eq(q/div,elapsed)&&integer(div,1,1e9))b.actual=q+'/'+div;else b.actual=String(elapsed);
      if(!index&&b.id===1&&measures[1]?.getAttribute('number')==='1')b.id=0;
      warn(where+'按原时值保留为不完全小节，请核对起拍与结束位置');
   }
   if(Number(raw)!==b.id)warn('部分原谱编号不连续，已顺排小节号，请核对对应位置');
   if(!eq(nominal/duration(state.beat),Math.round(nominal/duration(state.beat)))){
     const old=duration(state.beat),unit=Object.values(tags).find(d=>duration(d)===4/v);
     need(unit,where+'速度单位需修正');set('beat',unit);set('bpm',state.bpm*old/duration(unit));
     warn('个别拍号的点击单位已按等效速度换算，需核对');
   }
   score.bars.push(b);next=b.id+1;
 }
 if(slurs.size)warn('原谱有未结束的连奏线，请复核');
 if(hairpins.size||waves.size)warn('原谱有未结束的渐强渐弱或颤音波线，请复核');
 if(!knownTempo)warn('未给出数字速度，暂用四分音符每分钟 80 拍');
 if(!knownKey)warn('未给出调号，暂用无升降');
 if(!knownMeter)warn('未给出拍号，暂用 4/4');
 if(!knownPitch)warn('未给出移调信息，暂按实音谱处理，请核对乐器与中音 1');
 const play=playOrder(score.bars,times,warn);if(play)score.play=play;
 return {score,warnings:[...warnings]};
}
window.xml3={parse,creators};
})();
