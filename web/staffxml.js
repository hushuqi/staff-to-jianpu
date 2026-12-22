// Earlier projects store the expanded route but no per-repeat counts. Match
// every visited measure, including both endings, before writing any counts.
// A skipped passage or D.S. can otherwise look like an extra repeat.
function staffXMLRepeatCounts(s){
 const bars=s.bars,route=s.play,counts=new Map();
 if(!route?.length)return bars.some(b=>b.repeat_start||b.repeat_end||b.ending)?null:counts;
 let cursor=0,origin=0,open=false,second=false;
 for(let i=0;i<bars.length;i++){
  const b=bars[i],ending=String(b.ending||'').trim().replace(/\.$/,'');
  if(route[cursor++]!==b.id)return null;
  if(b.repeat_start){
   if(open)return null;
   origin=i;open=true
  }
  if(second?ending!=='2':ending&&ending!=='1')return null;
  second=false;
  if(ending==='1'&&!b.repeat_end)return null;
  if(!b.repeat_end)continue;
  if(ending==='1'){
   // A first ending is taken only once. The second pass skips that bar.
   if(i===origin)return null;
   for(let j=origin;j<i;j++)if(route[cursor++]!==bars[j].id)return null;
   second=true
  }else{
   let times=1;
   while(cursor<route.length&&route[cursor]===bars[origin].id){
    if(++times>12)return null; // same range as the MusicXML reader
    for(let j=origin;j<=i;j++)if(route[cursor++]!==bars[j].id)return null
   }
   if(times<2||ending&&times!==2)return null;
   if(times>2)counts.set(b.id,times)
  }
  open=false;origin=i+1
 }
 return !open&&!second&&cursor===route.length?counts:null
}
function staffXMLOrderWarning(s,origin=''){
 // Imported navigation instructions are flagged in the source description.
 // Free-text cues also need a check even if the stored route is linear.
 const jump=/\b(?:D\.?\s*[CS]\.?|Da\s+Capo|Dal\s+Segno|Coda|Segno)\b|[𝄋𝄌]/iu;
 if(jump.test(origin)||s.bars.some(b=>jump.test(b.text)||b.notes?.some(n=>jump.test(n.text))))
  return 'MusicXML 已导出。请在制谱软件中核对 D.C.、D.S. 或 Coda 等跳转。';
 return staffXMLRepeatCounts(s)?'':'MusicXML 已导出。演奏顺序与谱面反复未能完全匹配，请核对反复次数和跳转。'
}
// MusicXML 4, single written part. n.p is already written pitch. Only the
// transpose element describes how the instrument sounds relative to the part.
function staffMusicXML(s){
 const counts=staffXMLRepeatCounts(s);
 const x=v=>esc(String(v??'').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g,''));
 const types={w:'whole',h:'half',q:'quarter',e:'eighth',s:'16th',t:'32nd',x:'64th',g:'eighth'};
 const accidental=['flat-flat','flat','natural','sharp','double-sharp'];
 const direction=(content,placement='above',sound='')=>'<direction placement="'+placement+'"><direction-type>'+content+'</direction-type>'+sound+'</direction>';
 const words=t=>direction('<words>'+x(t)+'</words>');
 const states=effective(s), flat=[], measures=s.bars.map((b,i)=>{
   let group=null,left=0;
   return (b.rest?[{p:'R'}]:b.notes).map(n=>{
     if(n.tuplet){group=n.tuplet;left=group[0]}
     const e={n,i,k:flat.length,group:left?group:null,last:left===1,slur:'',trill:'',before:'',after:''};
     if(left)left--;
     flat.push(e);return e
   })
 });
 // Match spans in score order, before expanding any repeats. Number overlapping
 // slurs separately. A slur may end on the note that starts the next one.
 const slots={slur:[],trill:[],wedge:[]};
 function span(e,count,kind){
   const j=Math.min(flat.length-1,e.k+count-1), indexes=slots[kind];
   let id=indexes.findIndex(end=>kind==='slur'?end<=e.k:end<e.k);
   if(id<0)id=indexes.length;
   indexes[id]=j;
   return [flat[j],id%16+1]
 }
 for(const e of flat){
   const n=e.n;
   if(n.slur){
     const [end,id]=span(e,n.slur,'slur');
     if(end!==e){e.slur+='<slur type="start" number="'+id+'"/>';end.slur+='<slur type="stop" number="'+id+'"/>'}
   }
   if(n.wedge){
     const [end,id]=span(e,n.wedgeSpan||1,'wedge');
     e.before+=direction('<wedge type="'+n.wedge+'" number="'+id+'"/>','below');
     end.after+=direction('<wedge type="stop" number="'+id+'"/>','below')
   }
   if(n.tr||n.trillSpan){
     e.trill+='<trill-mark/>';
     if(n.trillSpan>1){
       const [end,id]=span(e,n.trillSpan,'trill');
       if(end!==e){e.trill+='<wavy-line type="start" number="'+id+'"/>';end.trill+='<wavy-line type="stop" number="'+id+'"/>'}
     }
     if(n.tr)e.trill+='<accidental-mark placement="above">'+accidental[alters.indexOf(n.tr.slice(1).replace(/-?\d$/,''))]+'</accidental-mark>'
   }
 }
 const out=['<?xml version="1.0" encoding="UTF-8"?>','<score-partwise version="4.0">','<work><work-title>'+x(s.title)+'</work-title></work>','<identification>'];
 const creators=window.xml3.creators(s.credit);
 for(const [type,name] of creators)out.push('<creator'+(type?' type="'+type+'"':'')+'>'+x(name)+'</creator>');
 if(creators.length)out.push('<miscellaneous><miscellaneous-field name="jianpu-credit">'+x(s.credit)+'</miscellaneous-field></miscellaneous>');
 out.push('</identification>','<part-list><score-part id="P1"><part-name>'+x(s.part)+'</part-name></score-part></part-list>','<part id="P1">');
 const gcd=(a,b)=>b?gcd(b,a%b):a;
 let divisions=0;
 s.bars.forEach((b,i)=>{
   const st=states[i],last=states[i-1]||{},entries=measures[i];
   const [beats,unit]=st.meter.split('/').map(Number);
   // Find a small exact timebase even for tuplets and multiply dotted notes.
   // Keep the preceding timebase whenever it already represents every value.
   let need=1;
   for(const e of entries){
     const [a,r]=e.group||[1,1];
     e.length=b.rest?4*beats/unit:dur(e.n.d)*r/a;
     const den=128*a/gcd(128*a,Math.round(e.length*128*a));
     need=need/gcd(need,den)*den
   }
   let attr='';
   if(!divisions||divisions%need){
     divisions=Math.min(need,10000000);
     attr+='<divisions>'+divisions+'</divisions>'
   }
   if(st.signature!==last.signature)attr+='<key><fifths>'+st.signature+'</fifths></key>';
   if(st.meter!==last.meter)attr+='<time><beats>'+beats+'</beats><beat-type>'+unit+'</beat-type></time>';
   if(!i){
     const chrom=s.transpose%12,oct=Math.trunc(s.transpose/12),dia=Math.sign(chrom)*[0,1,1,2,2,3,3,4,5,5,6,6][Math.abs(chrom)];
     attr+='<clef><sign>G</sign><line>2</line></clef><transpose><diatonic>'+dia+'</diatonic><chromatic>'+chrom+'</chromatic>'+(oct?'<octave-change>'+oct+'</octave-change>':'')+'</transpose>'
   }
   out.push('<measure number="'+b.id+'"'+(b.actual?' implicit="yes"':'')+'>');
   if(b.break_before&&i)out.push('<print new-system="yes"/>');
   const ending=(String(b.ending||'').match(/[0-9]+/g)||[]).join(',');
   if(b.repeat_start||b.double||ending){
     out.push('<barline location="left">'+(b.repeat_start?'<bar-style>heavy-light</bar-style>':b.double?'<bar-style>light-light</bar-style>':'')+
       (ending?'<ending number="'+ending+'" type="start">'+x(b.ending)+'</ending>':'')+(b.repeat_start?'<repeat direction="forward"/>':'')+'</barline>')
   }
   if(attr)out.push('<attributes>'+attr+'</attributes>');
   if(b.mark!=null&&b.mark!=='')out.push(direction('<rehearsal enclosure="square">'+x(b.mark)+'</rehearsal>'));
   if(b.text)out.push(words(b.text));
   if(b.ending&&!ending)out.push(words(b.ending));
   if(st.bpm!==last.bpm||st.beat!==last.beat){
     out.push(direction('<metronome><beat-unit>'+types[st.beat[0]]+'</beat-unit>'+'<beat-unit-dot/>'.repeat(st.beat.length-1)+'<per-minute>'+st.bpm+'</per-minute></metronome>','above','<sound tempo="'+Number((st.bpm*dur(st.beat)).toFixed(8))+'"/>'))
   }
   const active=new Map(),changed=(st.signature>0?'FCGDAEB':'BEADGCF').slice(0,Math.abs(st.signature));
   for(const e of entries){
     const {n,group,k}=e,rest=n.p==='R',grace=n.d==='g';
     if(n.text)out.push(words(n.text));
     if(n.dyn&&dyns.includes(n.dyn))out.push(direction('<dynamics><'+n.dyn+'/></dynamics>','below'));
     if(e.before)out.push(e.before);
     const tiedFrom=!rest&&flat[k-1]?.n.tie&&flat[k-1].n.p===n.p;
     const tiedTo=!rest&&n.tie&&flat[k+1]?.n.p===n.p;
     const ties=tag=>(tiedFrom?'<'+tag+' type="stop"/>':'')+(tiedTo?'<'+tag+' type="start"/>':'');
     let note='<note>'+(grace?'<grace slash="yes"/>':''),acc='';
     if(rest)note+=b.rest?'<rest measure="yes"/>':'<rest/>';
     else{
       const [,step,alter,octave]=n.p.match(/^([A-G])([b#]*)(-?\d)$/),alt=alters.indexOf(alter)-2;
       const pos=step+octave,previous=active.get(pos)??(changed.includes(step)?Math.sign(st.signature):0);
       if(n.acc||(!tiedFrom&&previous!==alt))acc='<accidental'+(n.acc?' cautionary="yes"':'')+'>'+accidental[alt+2]+'</accidental>';
       if(!tiedFrom||n.acc)active.set(pos,alt);
       note+='<pitch><step>'+step+'</step>'+(alt?'<alter>'+alt+'</alter>':'')+'<octave>'+octave+'</octave></pitch>'
     }
     if(!grace)note+='<duration>'+Math.round(e.length*divisions)+'</duration>'+ties('tie');
     note+='<voice>1</voice>';
     if(!b.rest)note+='<type>'+types[n.d[0]]+'</type>'+'<dot/>'.repeat(n.d.length-1)+acc;
     let notation=ties('tied')+e.slur;
     if(group){
       note+='<time-modification><actual-notes>'+group[0]+'</actual-notes><normal-notes>'+group[1]+'</normal-notes></time-modification>';
       if(n.tuplet)notation+='<tuplet type="start"/>';
       if(e.last)notation+='<tuplet type="stop"/>'
     }
     if(e.trill)notation+='<ornaments>'+e.trill+'</ornaments>';
     const arts=['accent','staccato','tenuto'].filter(a=>n[a]).map(a=>'<'+a+'/>').join('');
     if(arts)notation+='<articulations>'+arts+'</articulations>';
     out.push(note+(notation?'<notations>'+notation+'</notations>':'')+'</note>');
     if(e.after)out.push(e.after)
   }
   const final=i===s.bars.length-1,times=counts?.get(b.id);
   if(b.repeat_end||ending||final)out.push('<barline location="right">'+(b.repeat_end||final?'<bar-style>light-heavy</bar-style>':'')+
     (ending?'<ending number="'+ending+'" type="'+(b.repeat_end?'stop':'discontinue')+'"/>':'')+
     (b.repeat_end?'<repeat direction="backward"'+(times?' times="'+times+'"':'')+'/>':'')+'</barline>');
   out.push('</measure>')
 });
 out.push('</part>','</score-partwise>');
 return out.join('\n')
}
