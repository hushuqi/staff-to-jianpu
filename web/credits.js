// Only explicit bylines on the printed first page. No file names or PDF metadata.
async function pdfCredits(src){
 if(src?.mime!=='application/pdf'||!src.data)return '';
 let doc;
 try{
  doc=(await getDoc(src)).pdfDoc;
  const page=await doc.getPage(1),vp=page.getViewport({scale:1}),lines=[];
  const {items}=await page.getTextContent();
  for(const item of items){
   if(!item.str?.trim()||!item.transform)continue;
   const [x,y]=vp.convertToViewportPoint(item.transform[4],item.transform[5]);
   if(y<0||y>vp.height*.32||x>=vp.width||x+item.width<0)continue;
   const h=Math.max(1,item.height),s=item.str.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/gu,'').trim();
   if(s)lines.push({s,x,y,h,right:x+item.width})
  }
  // Text objects in a PDF need not be in reading order. Rejoin nearby fragments
  // (including individual characters), without merging columns or staff systems.
  const rows=[];
  for(const a of lines.sort((a,b)=>a.y-b.y)){
   let row=rows.at(-1);
   if(!row||a.y-row.y>Math.min(row.h,a.h)*.29)rows.push(row={y:a.y,h:a.h,parts:[]});
   row.parts.push(a)
  }
  const fields=[];
  for(const row of rows){
   let prev=null;
   for(const a of row.parts.sort((a,b)=>a.x-b.x)){
    const gap=prev?a.x-prev.right:Infinity,em=prev?Math.max(a.h,prev.h):a.h;
    if(prev&&gap>-.5*em&&gap<1.75*em&&Math.min(prev.h,a.h)>.55*em){
     prev.s+=(gap>.13*em?' ':'')+a.s;prev.right=a.right
    }else fields.push(prev={...a})
   }
  }
  const roles='词曲作者|詞曲作者|作词作曲|作詞作曲|作曲家|作曲|作词|作詞|填词|填詞|词曲|詞曲|编配|編配|编曲|編曲|改编|改編|配器|译配|譯配|制谱|製譜|制譜|记谱|記譜|抄谱|抄譜|打谱|打譜|扒谱|校谱|校譜|作者|词|詞|曲';
  const head=new RegExp('^('+roles+')\\s*(:?)\\s*(.+)$','u'),tail=new RegExp('^(.+?)\\s*('+roles+')$','u');
  const eng=/^((?:(?:lyrics?|words?)\s+(?:and|&)\s+music|music\s+(?:and|&)\s+(?:lyrics?|words?))(?:\s+by)?|(?:music|lyrics?|words?|composed|arranged|written|orchestrated|engraved|transcribed|typeset)\s+by|composer|lyricist|arranger|orchestrator|engraver|author|arr\.|music(?=\s*:)|lyrics?(?=\s*:)|words?(?=\s*:))(?:\s*:\s*|\s+)(.+)$/iu;
  const result=[],seen=new Set();
  const add=(s,f)=>{
   s=s.trim().replace(/\s+/gu,' ').replace(/(\p{Script=Han}) (?=\p{Script=Han})/gu,'$1');
   if(!s||s.length>105||/(?:软件|印刷|打印|网站|工具|系统|工作室|出版|版权所有|合唱团|乐队|乐团|版权|练习|歌谱|示例|未知|佚名|不详|无名氏|muse\s*score|sibelius|finale|lilypond|dorico|adobe|acrobat|pdf|software|copyright|unknown|anonymous|untitled|title|processor|noteflight|staffpad|composer name|your name|score editor)/iu.test(s))return;
   let role,name;
   const en=s.match(eng),zh=s.match(head),suffix=s.match(tail);
   if(en){role=en[1];name=en[2]}
   else if(zh&&(zh[1].length>1||zh[2])){role=zh[1];name=zh[3]}
   else if(suffix){
    name=suffix[1];role=suffix[2];
    // A single 曲 can be the ending of a title. Accept it only in byline
    // position, and reject common genre names even if placed at the right.
    if(role.length===1&&(f.x<vp.width*.52||f.h>vp.width*.031||/(?:进行|進行|乐|樂|协奏|奏鸣|舞|序|练习|圆舞|变奏|狂想|幻想|小夜|交响|前奏|间奏|歌曲|组|夜|随想|回旋|插|主题|终|牧歌)曲$/u.test(s)))return
   }else return;
   name=name.trim();
   if(!/^(?:[\p{Script=Han}]{2,5}(?:[·・、和与][\p{Script=Han}]{1,6}){0,4}|[\p{Script=Latin}\p{M}][\p{Script=Latin}\p{M} .’'\-]{1,57})$/u.test(name))return;
   if(/(?:民歌|民谣|乐谱|乐章|合集|专辑|独奏|合奏|歌集|作品|先生|女士|姓名|签名|原创|根据|简谱|五线谱|佚名|无名|歌曲|进行曲|作曲|编配|制谱)/u.test(name))return;
   const key=role.toLowerCase().replace(/^(?:作曲家?|music(?: by)?|composed by|composer)$/u,'曲').replace(/^(?:作词|词|作詞|詞|lyrics?(?: by)?|lyricist)$/u,'词').replace(/^(?:arr\.|arranger|arranged by)$/u,'编配')+'|'+name.toLowerCase().replace(/[ .]/gu,'');
   if(!seen.has(key)){seen.add(key);result.push(s)}
  };
  for(const f of fields){
   if(f.s.length>350)continue;
   const raw=f.s.replace(/\s+/gu,' ').replace(/(作|填|词|詞) (?=[词曲詞])/gu,'$1')
    .replace(/([\p{Script=Han}]{2,5}(?:词|曲|编配|改编|制谱|编曲)) (?=[\p{Script=Han}]{2,5}(?:词|曲|编配|改编|制谱|编曲)(?: |$))/gu,'$1|');
   const segments=raw.split(/\s*[;|,]\s*|\s+(?=(?:作曲|作词|填词|词曲|编配|编曲|改编|配器|制谱|记谱|抄谱|作者|[词曲]\s*:|arranged by|music by|words by|lyrics by|composer:|arranger:))/iu);
   for(const s of segments)add(s,f)
  }
  return result.join('　')
 }catch{return ''}
 finally{try{await doc?.destroy()}catch{}}
}
