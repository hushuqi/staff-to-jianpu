/* Offline, DOM-free, single-part Jianpu typesetter. Input uses written pitches. */
(function (global) {
  'use strict';
  const W=900, L=8, RIGHT=892, SPACE=RIGHT-L, INK='#14292d', KEY='#06685f', GREY='#506a6c';
  const NAMES='CDEFGAB', NAT=[0,2,4,5,7,9,11], MOD={bb:-2,b:-1,'':0,'#':1,'##':2};
  const GLYPH=['bb','b','n','#','##'], TIME={w:4,h:2,q:1,e:.5,s:.25,t:.125,x:.0625,g:0};
  const round=v=>Math.round(v*100)/100;
  const esc=s=>String(s??'').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g,'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
  const width=(value,size=14)=>[...String(value||'')].reduce((w,ch)=>w+(ch.charCodeAt(0)>127?1:.62),0)*size;
  const txt=(x,y,s,sz=14,col=INK,align='middle',style='font-weight="600"')=>
    '<text x="'+round(x)+'" y="'+round(y)+'" text-anchor="'+align+'" font-size="'+round(sz)+'" fill="'+col+'" '+style+'>'+esc(s)+'</text>';
  const italic='font-style="italic" font-family="Times New Roman,Times,serif" font-weight="bold"';
  const line=(a,b,c,d,w=1.4,color=INK)=>'<path d="M'+round(a)+' '+round(b)+'L'+round(c)+' '+round(d)+'" fill="none" stroke="'+color+'" stroke-width="'+w+'"/>';
  const dot=(x,y,r=1.85,color=INK)=>'<circle cx="'+round(x)+'" cy="'+round(y)+'" r="'+r+'" fill="'+color+'"/>';
  const rectangle=(x,y,w,h,attributes='')=>'<rect x="'+round(x)+'" y="'+round(y)+'" width="'+round(w)+'" height="'+round(h)+'" '+attributes+'/>';
  function arc(a,z,y,h,fromPrev=false,toNext=false) {
    const d=z-a;
    if (d<=0) return '';
    const a1=fromPrev?y-h:y, z1=toNext?y-h:y, top=y-h*(fromPrev||toNext?1:1.33);
    const p=round(a+d*.27), q=round(z-d*.27), s=round(top), t=round(top+2.15);
    return '<path pointer-events="none" fill="'+INK+'" d="M'+round(a)+' '+round(a1)+' C'+p+' '+s+' '+q+' '+s+' '+round(z)+' '+round(z1)+' C'+q+' '+t+' '+p+' '+t+' '+round(a)+' '+round(a1)+'Z"/>';
  }
  function accidental(x,y,type,color=INK) {
    const paths={
      b:'M-2 -11V6Q7 -1 3 -3Q1 -4 -2 -1M-2 4Q4 -2 1 -2L-2 0Z',
      '#':'M-2.6 -8V10M2.6 -10V8 M-5 -3L5 -6V-4L-5 -1ZM-5 4L5 1V3L-5 6Z',
      n:'M-2.5 -10V5L2.5 3V10 M2.5 3V-5L-2.5 -3 M-2.5 -2L2.5 -4M-2.5 4L2.5 2',
      '##':'M-4 -4L4 4M4 -4L-4 4M-4 -1V-4H-1M1 -4H4V-1M4 1V4H1M-1 4H-4V1'
    };
    if(type==='bb')return accidental(x-3.6,y,'b',color)+accidental(x+3.6,y,'b',color);
    if(!Object.prototype.hasOwnProperty.call(paths,type))return '';
    return '<path transform="translate('+round(x)+' '+round(y)+')" d="'+paths[type]+'" stroke="'+color+'" fill="'+(type==='#'?color:'none')+'" stroke-width="1.35"/>';
  }
  function beatMark(x,y,d,bpm){
    const flags=Math.max(0,'whqestx'.indexOf(d[0])-2), solid=!'wh'.includes(d[0]);
    let g='<ellipse cx="'+round(x+3)+'" cy="'+round(y-3.5)+'" rx="4.6" ry="2.8" transform="rotate(-22 '+round(x+3)+' '+round(y-3.5)+')" stroke="'+KEY+'" stroke-width="1.5" fill="'+(solid?KEY:'none')+'"/>';
    if(d[0]!=='w')g+=line(x+7.4,y-4,x+7.4,y-19,1.4,KEY);
    for(let i=0;i<flags;i++)g+=line(x+7.5,y-18+3*i,x+13,y-13+3*i,2,KEY);
    let xx=x+(flags?15:10);
    for(let i=1;i<d.length;i++){g+=dot(xx+2,y-3.5,1.4,KEY);xx+=5}
    return g+txt(xx+4,y,'= '+bpm,16,KEY,'start');
  }
  const meterW=m=>m.some(n=>n>=10)?41:32;
  function meter(x,y,m){
    const cx=x+meterW(m)/2;
    return txt(cx,y-3,m[0],16)+line(x+6,y,x+meterW(m)-6,y)+txt(cx,y+16,m[1],16);
  }
  const mstr=b=>b.m.join('/');
  function pitch(s){
    const a=/^([A-G])(bb|b|##|#)?(-?\d)$/.exec(String(s));
    if(!a)return null;
    const i=NAMES.indexOf(a[1]),o=Number(a[3]);
    return [o*7+i,12*(o+1)+NAT[i]+MOD[a[2]||'']];
  }
  const mod7=v=>(v%7+7)%7;
  function signature(anchor,sig){
    const [base,root]=pitch(anchor)||pitch('C4');
    const changed=(sig<0?'BEADGCF':'FCGDAEB').slice(0,Math.min(7,Math.abs(sig)));
    const key=NAT.map((_,i)=>{
      const letter=base+i,j=mod7(letter);
      return (Math.floor(letter/7)+1)*12+NAT[j]+(changed.includes(NAMES[j])?Math.sign(sig):0)-root-NAT[i];
    });
    return {base,root,key};
  }
  function keyText(b,prior){
    const label=String(b.label).replace(/^([A-G])(b|#)$/,(m,a,s)=>(s==='b'?'♭':'♯')+a);
    const signs=['♭♭','♭','♮','♯','♯♯'], changes=[];
    if(prior&&!b.key.some(Boolean))prior.key.forEach((alt,j)=>{if(alt&&!b.key[j])changes.push('♮'+(j+1))});
    b.key.forEach((alt,j)=>{if(alt)changes.push((signs[alt+2]||'?')+(j+1))});
    return '1 = '+label+(changes.length?'  ('+changes.join(' ')+')':'');
  }
  const dur=d=>TIME[d[0]]*(2-2**(1-d.length));
  function timeSignature(s){
    const m=/^([1-9]\d?)\/(1|2|4|8|16|32)$/.exec(String(s));
    return m?[Number(m[1]),Number(m[2])]:[4,4];
  }
  const fmtD=d=>/^([whqestx]\.{0,3}|g)$/.test(d)?String(d):'q';
  function unitGroup(m,d){
    const [count,den]=m;
    if(den>=8&&count%3===0)return 12/den;
    if(den===4&&count===6)return 3;
    if(count<=4)return 4/den;
    return dur(d)||1;
  }
  function tokens(seq){
    if(typeof seq==='string')seq=seq.trim().split(/\s+/).filter(Boolean);
    return Array.isArray(seq)?seq.map(n=>{
      if(typeof n!=='string')return n||{};
      const [p,d]=n.split(':');return {p,d};
    }):[];
  }
  // The accidental state is scoped to a written octave. A tie carries only its own pitch.
  function spell(b,n,prev,stable,state){
    const P=pitch(n.p);
    if(!P){n.num=n.p==='R'?0:'?';n.oct=0;return}
    const [letter,midi]=P,degree=mod7(letter-b.base);
    n.num=degree+1;n.oct=Math.floor((letter-b.base)/7);
    const alt=midi-b.root-12*n.oct-NAT[degree],def=b.key[degree],sym=GLYPH[alt+2];
    const altered=alt!==def, continuation=prev&&prev.tie&&prev.p===n.p;
    const {active,after,warn,reminded,changed}=state;
    if(continuation){
      if(n.acc||(!n.i&&!stable[degree]&&altered))n.sign=sym;
      else if(!n.i&&altered)n.lineSign=sym;
      if(altered)after.add(letter);
    }else{
      const remind=!altered&&warn.has(degree)&&!reminded.has(letter);
      if(n.acc||alt!==(active.get(letter)??def)||after.has(letter)||remind){
        n.sign=sym;active.set(letter,alt);
      }
      after.delete(letter);
    }
    if(altered){
      changed.add(letter);warn.add(degree);
      for(const pos of reminded)if(mod7(pos-b.base)===degree)reminded.delete(pos);
    }else{
      changed.delete(letter);reminded.add(letter);
    }
    if(!sym)n.num='?';
  }
  function slots(b,n){
    const {d,num}=n,whole=d==='rest',out=[];
    function add(v,level=0,dots=0){
      out.push({v,level,dots,duration:(2-2**-dots)/2**level});
    }
    if(n.empty){add('＋');return out}
    if(whole){
      const [count,den]=b.m;
      if(den===8&&count>=6&&count%3===0)for(let i=0;i<count/3;i++)add(0,0,1);
      else if(den>4)for(let i=0;i<count;i++)add(0,Math.log2(den)-2);
      else for(let i=0;i<count*4/den;i++)add(0);
    }else if(!'hw'.includes(d[0])){
      add(num,d==='g'?2:Math.max(0,'whqestx'.indexOf(d[0])-2),d.length-1);
    }else{
      const v=dur(d),compound=b.m[0]%3===0&&b.m[0]>3;
      if(compound&&b.m[1]===8&&v%1.5===0&&Math.abs(n.offset%1.5)<1e-6){
        for(let j=0;j<v/1.5;j++)add(num,0,1);
      }else{
        for(let j=0;j<Math.floor(v);j++)add((j===0||(compound&&b.m[1]===4&&j%3===0))?num:(num?'-':0));
        const tail=v%1;
        if(tail)add(num,1,Math.round(-Math.log2(2-2*tail)));
      }
    }
    return out;
  }
  function prep(score){
    const bars=[],notes=[],stack=[];
    let carried=new Set(),prev;
    const settings={};
    for(const field of ['meter','anchor','label','beat','bpm','signature'])settings[field]=score[field];
    (score.bars||[]).forEach((raw,k)=>{
      for(const field in settings)if(raw[field]!=null)settings[field]=raw[field];
      const b={...raw,...settings,k,notes:[],...signature(settings.anchor,Number(settings.signature)||0),
        m:timeSignature(settings.meter),id:raw.id??(prev&&Number.isSafeInteger(Number(prev.id))?Number(prev.id)+1:k+1),
        returnMeter:null,final:false,
        label:settings.label||'C',beat:fmtD(settings.beat),bpm:Number(settings.bpm)||80};
      b.step=unitGroup(b.m,b.beat);b.nominal=4*b.m[0]/b.m[1];
      b.newMeter=!prev||mstr(b)!==mstr(prev);
      b.newTempo=!prev||prev.beat!==b.beat||prev.bpm!==b.bpm;
      b.newKey=!prev||prev.label!==b.label||prev.anchor!==b.anchor||prev.signature!==b.signature;
      b.keyLabel=b.newKey?keyText(b,prev):'';
      if(b.repeat_start)stack.push(b.m);
      if(!k)b.repeat_start=false;
      if(b.repeat_end){
        const ret=stack.pop()||(bars[0]||b).m;
        if(ret.join('/')!==mstr(b))b.returnMeter=ret;
      }
      const stable=b.key.map((a,i)=>prev&&prev.anchor===b.anchor&&prev.key[i]===a);
      const warn=new Set([...carried].map(v=>mod7(v-b.base)).filter(d=>stable[d]));
      const state={active:new Map(),after:new Set(),warn,reminded:new Set(),changed:new Set()};
      const list=b.rest?[{p:'R',d:'rest'}]:tokens(raw.notes);
      if(!list.length)list.push({empty:true,d:'q',p:'R'});
      let pos=0,left=0,factor=1;
      list.forEach((original,i)=>{
        const n={...original,i,bar:k,index:notes.length,offset:pos,sign:'',lineSign:'',tupletCount:0,
          d:b.rest?'rest':fmtD(original.d)};
        if(Array.isArray(n.tuplet)&&n.tuplet[0]>1&&n.tuplet[1]>0){
          left=Math.min(64,Math.floor(n.tuplet[0]));factor=Math.min(64,Number(n.tuplet[1]))/left;
          n.tupletCount=left;
        }
        n.duration=b.rest?b.nominal:dur(n.d)*(left?factor:1);
        if(left)left--;
        spell(b,n,notes[notes.length-1],stable,state);
        n.slots=slots(b,n);
        let elapsed=0;
        const grace=n.d==='g';
        n.slots.forEach((s,j)=>{
          s.shift=j?0:Math.max((n.sign||'').length,(n.lineSign||'').length)*10.5;
          s.w=.90*(grace?23:s.level>1?29:s.level?34:42)+s.dots*6.5+s.shift;
          s.time=pos+elapsed;
          elapsed+=s.duration;
        });
        n.w=n.slots.reduce((v,s)=>v+s.w,0);
        n.upper=19+Math.max(n.oct,0)*5.8+(n.tr&&!n.trillSpan?18:0)+(n.staccato?8:0)+(n.accent?10:0)+(n.tenuto?6:0);
        n.lower=18+Math.max(...n.slots.map(s=>s.level))*4.2+Math.max(-n.oct,0)*6;
        pos+=n.duration;
        notes.push(n);b.notes.push(n);
      });
      carried=state.changed;
      b.pickup=!k&&b.actual!=null?Math.max(0,b.nominal-pos):0;
      b.prefix=(b.double?9:0)+(b.newMeter?meterW(b.m):0)+(b.repeat_start?20:0)+6;
      b.suffix=(b.repeat_end?17:k===score.bars.length-1?8:3)+(b.returnMeter?meterW(b.returnMeter):0)+4;
      b.weight=b.notes.reduce((sum,n)=>sum+n.w,0);
      b.metaWidth=(b.newKey?width(b.keyLabel,16)+12:0)+(b.newTempo?50+width(b.bpm,16):0)+width(b.text);
      b.w=Math.max(b.prefix+b.suffix+b.weight,width(b.mark,15)+width(b.ending,15)+63,74);
      bars.push(b);prev=b;
    });
    return {bars,notes};
  }

  // Reconstruct printed systems in source-page coordinates. Do not guess any
  // missing measures: incomplete/manual bookmarks use the print layout.
  function mappedSystems(bars,links) {
    if(!links||!bars.length)return null;
    const rows=[],bounds=new Map();
    for(const b of bars){
      const ref=links[b.k],page=ref?.page,box=ref?.box;
      if(!Number.isInteger(page)||page<1||!Array.isArray(box)||box.length!==4||!box.every(Number.isFinite))return null;
      const [x,y,w,h]=box,z=x+w,bottom=y+h,mid=y+h/2;
      if(x<0||y<0||w<.001||h<.001||z>1.00001||bottom>1.00001)return null;
      let r=rows[rows.length-1];
      if(r&&(page<r.page||page===r.page&&mid<r.mid-.3*Math.min(r.h,h)))return null;
      if(!r||page!==r.page||mid-r.mid>.3*Math.min(r.h,h)){
        r={start:b.k,page,mid,h,top:y,bottom,runs:[]};rows.push(r);
      }
      r.top=Math.min(r.top,y);r.bottom=Math.max(r.bottom,bottom);r.end=b.k;
      if(!bounds.has(page))bounds.set(page,{x,z});
      const range=bounds.get(page);range.x=Math.min(range.x,x);range.z=Math.max(range.z,z);
      const last=r.runs[r.runs.length-1];
      // Shared source rectangles are common for a multimeasure rest.
      if(last&&Math.abs(last.x-x)<.00005&&Math.abs(last.z-z)<.00005){
        last.bars.push(b);
      }else{
        if(last&&(x<=last.x||z<=last.z))return null;
        r.runs.push({x,z,bars:[b]});
      }
    }
    const result=new Map();
    for(let i=0;i<rows.length;i++){
      const r=rows[i],runs=r.runs,first=runs[0],last=runs[runs.length-1],range=bounds.get(r.page);
      const next=bars[r.end+1],cue=next?.newMeter?next.m:null;
      // Include the clef, pickup indent and any courtesy signature in the
      // right margin. Leave space beside the last bar for a meter reminder.
      const span=last.z-first.x;
      const x=Math.max(0,(first.x-range.x<.09?range.x:first.x)-.012);
      const z=Math.min(1,Math.max(range.z-last.z<.09?range.z:last.z,last.z+(cue?(meterW(cue)+6)/850*span:0))+.012);
      const w=z-x;
      const extra=Math.min(.018,r.h*.22);
      const prev=rows[i-1],after=rows[i+1];
      const extraTop=prev?.page!==r.page||runs.some(run=>run.bars.some(b=>b.mark))?extra:Math.min(extra,.006);
      const top=Math.max(0,r.top-extraTop);
      const bottom=Math.min(1,r.bottom+Math.min(.004,r.h*.05),
        after?.page===r.page?Math.max(r.bottom,after.top):1);
      const staff={page:r.page,box:[x,top,w,bottom-top]};
      // Midpoints undo the small padding around detected barlines. All bars
      // in the same printed rest keep separate, clickable subcolumns.
      let left=(first.x-x)/w,units=W;
      const columns=[];
      for(let k=0;k<runs.length;k++){
        const run=runs[k],following=runs[k+1];
        const right=((following?(run.z+following.x)/2:run.z)-x)/w;
        if(run.bars.length>1)markLongRests(run.bars);
        const sizes=run.bars.map(compactWidth),total=sizes.reduce((s,v)=>s+v,0);
        units=Math.max(units,total/(right-left));
        let a=left;
        for(let j=0;j<sizes.length;j++){
          const end=j+1===sizes.length?right:a+(right-left)*sizes[j]/total;
          columns.push({b:run.bars[j].k,left:a,right:end});
          a=end;
        }
        left=right;
      }
      // Work at full digit size internally. A single uniform scale for the
      // whole row avoids squeezing accidentals, octave dots and slurs.
      result.set(r.start,{staff,columns,end:r.end,units:Math.ceil(units)});
    }
    return result;
  }

  function markLongRests(group){
    const silent=b=>{
      const n=b.notes[0];
      return b.notes.length===1&&n.p==='R'&&!n.empty&&!n.text&&!n.dyn&&!n.tuplet&&
        !n.tie&&!n.slur&&!n.wedge&&!n.trillSpan&&!b.actual&&Math.abs(n.duration-b.nominal)<1e-7;
    };
    for(let i=0;i<group.length;){
      if(!silent(group[i])){i++;continue}
      let j=i+1;
      for(;j<group.length;j++){
        const b=group[j];
        if(!silent(b)||b.mark||b.text||b.double||b.break_before||b.ending||b.newMeter||b.newKey||b.newTempo||
            b.repeat_start||group[j-1].repeat_end)break;
      }
      if(j-i>1){
        const rest={first:group[i].k,last:group[j-1].k};
        for(let k=i;k<j;k++)group[k].longRest=rest;
      }
      i=j;
    }
  }

  function compactWidth(b){
    const labels=width(String(b.id),14)+10+(b.mark?width('['+b.mark+']',15)+12:0)+
      (b.ending?width(b.ending,16)+12:0);
    if(b.longRest){
      if(b.k>b.longRest.first)b.prefix=0;
      if(b.k<b.longRest.last)b.suffix=0;
      return Math.max(labels,24+b.prefix+b.suffix);
    }
    b.weight=0;
    for(const n of b.notes){
      n.w=0;
      for(const s of n.slots){
        const size=n.d==='g'?17:s.level>1?20:s.level?22:s.v==='-'||n.slots.length>1?21:24;
        s.w=size+s.dots*6.5+s.shift;n.w+=s.w;
      }
      b.weight+=n.w;
    }
    return Math.max(labels,b.prefix+b.suffix+b.weight);
  }

  // Break at barlines. Balance consecutive rows without stretching the final bar across the page.
  function naturalEnds(bars){
    const n=bars.length, costs=Array(n+1).fill(Infinity),ends=[];
    costs[n]=0;
    for(let i=n-1;i>=0;i--){
      let total=0;
      for(let j=i;j<n&&j<i+24;j++){
        if(j>=i+6&&!bars[j].longRest)break;
        if(j!==i&&bars[j].break_before)break;
        total+=bars[j].w;
        const next=bars[j+1],room=SPACE-(next?.newMeter?meterW(next.m):0);
        if(total>room*1.065&&j!==i)break;
        const ratio=total/room, end=!next||next.break_before;
        const white=Math.max(0,1-ratio);
        const cost=1+(bars[j].longRest&&bars[j].longRest.last>j?20:0)+white*white*(end ? .55 : 2.5)+Math.max(0,ratio-1)**2*4+
          (end&&j===i&&i>0&&!bars[i].break_before ? .16 : 0)+costs[j+1];
        if(cost<costs[i]){costs[i]=cost;ends[i]=j+1}
      }
    }
    return ends;
  }

  // The upper staff has its own spacing rules for noteheads and beams.
  // Align barlines when feasible without shrinking an entire line for one short rest.
  function engravedGrid(group,edge){
    if(!edge||edge.length!==group.length+1||edge.some((v,i)=>!Number.isFinite(v)||v<0||v>1||(i&&v<=edge[i-1])))return null;
    return fitGrid(group,group.map(compactWidth),edge)
  }
  function fitGrid(group,widths,edge){
    const total=widths.reduce((a,b)=>a+b,0),room=edge.at(-1)-edge[0];
    const ideal=Math.max(W,...widths.map((w,i)=>edge[i+1]>edge[i]?w/(edge[i+1]-edge[i]):W*1.2));
    const units=Math.ceil(Math.max(total/room,Math.min(ideal,W*1.20)));
    let left=edge[0],remaining=total;
    const columns=group.map((b,i)=>{
      remaining-=widths[i];
      const right=Math.min(edge.at(-1)-remaining/units,Math.max(left+widths[i]/units,edge[i+1]));
      const col={b:b.k,left,right};left=right;return col
    });
    return {columns,units}
  }
  // Only use the edited staff for spacing. The notes passed to prep(), spans()
  // and ornaments() are always the complete, uninterrupted imported score.
  // In particular an inserted bar must not eat a tied note or extend a slur.
  function referenceGrid(bars,plan){
    const result=new Map();
    for(const {left,cells} of plan){
      const group=cells.map(c=>c.b==null?{k:null}:bars[c.b]);
      const actual=group.filter(b=>b.k!=null);
      if(!actual.length)continue;
      // A gap in the staff comparison must not become part of a multibar rest.
      for(let i=0;i<group.length;){
        if(group[i].k==null){i++;continue}
        let j=i+1;
        while(j<group.length&&group[j].k!=null&&cells[j].removed===cells[i].removed)j++;
        markLongRests(group.slice(i,j));i=j;
      }
      const widths=group.map((b,i)=>{
        if(b.k==null)return Math.max(52,width(cells[i].label,13)+10);
        b.removed=cells[i].removed;
        return Math.max(compactWidth(b),b.removed?64:0);
      });
      const edge=[left,...cells.map(c=>c.right)];
      const grid=fitGrid(group,widths,edge);
      grid.gaps=[];
      grid.columns=grid.columns.filter((c,i)=>{
        if(c.b!=null)return true;
        grid.gaps.push({...c,label:cells[i].label});return false
      });
      grid.end=actual.at(-1).k;
      result.set(actual[0].k,grid);
    }
    return result
  }
  function systems(bars,links,edges,reference){
    const paired=reference?referenceGrid(bars,reference):mappedSystems(bars,links),n=bars.length;
    if(!paired){
      markLongRests(bars);
      for(const b of bars)if(b.longRest)b.w=compactWidth(b);
    }
    const ends=paired?null:naturalEnds(bars),rows=[];
    for(let i=0;i<n;){
      let grid=paired?.get(i);const e=grid?grid.end+1:ends[i]||i+1,group=bars.slice(i,e),next=bars[e];
      if(!grid){
        for(const b of group)delete b.longRest;
        markLongRests(group);
        if(edges)grid=engravedGrid(group,edges[rows.length]);
      }
      const weight=group.reduce((sum,b)=>sum+b.w,0),cue=next?.newMeter?next.m:null;
      const room=SPACE-(cue?meterW(cue):0),finish=!next||next.break_before;
      const len=weight>room*1.065?weight:finish?Math.min(room,weight*1.38):room;
      const r={index:rows.length,start:i,end:e-1,bars:group,notes:[],arcs:[],tuplets:[],cue,
        edge:L+len,scale:Math.min(1,room/len),top:27,low:25,dyn:false,annotation:false,meta:false,ending:false};
      if(grid){
        r.grid=grid;r.scale=W/grid.units;
        r.reference=!!reference;
        r.edge=grid.columns[grid.columns.length-1].right*grid.units;
        r.left=grid.columns[0].left*grid.units;
      }
      let x=L;
      for(const b of group){
        if(grid){
          const c=grid.columns[b.k-i];
          x=c.left*grid.units;b.span=(c.right-c.left)*grid.units;
        }else b.span=b.w*len/weight;
        b.x=x;
        const stretch=(b.span-b.prefix-b.suffix)/b.weight;
        let pos=x+b.prefix;
        for(const n of b.notes){
          n.row=r.index;n.left=pos;
          for(const s of n.slots){
            const sw=s.w*stretch;
            s.x=pos+sw*.5+stretch*(s.shift*.5-s.dots*3.25);
            pos+=sw;
          }
          n.right=pos;n.x=n.slots[0].x;n.last=n.x;
          for(const s of n.slots)if(s.v!=='-')n.last=s.x;
          n.visibleSign=n.sign||(b.k===i&&!n.i?n.lineSign:'');
          n.top=n.upper+(n.last!==n.x&&n.num?10:0);
          r.top=Math.max(r.top,n.top);
          r.low=Math.max(r.low,n.lower);
          r.dyn=r.dyn||!!n.dyn;r.annotation=r.annotation||!!n.text;r.notes.push(n);
        }
        r.meta=r.meta||!!b.metaWidth;
        r.ending=r.ending||!!b.ending;
        x+=b.span;
      }
      // Short pickup bars may share unused header space with following bars.
      let limit=RIGHT/r.scale;
      for(let k=group.length-1;k>=0;k--){
        const b=group[k];
        if(b.metaWidth){
          b.metaRight=limit;
          const start=b.notes[0].x-4;
          b.metaStart=grid?Math.min(start,Math.max(b.x,limit-b.metaWidth-4)):start;
          limit=b.metaStart-8;
        }
      }
      rows.push(r);i=e;
    }
    return rows;
  }

  function spans(rows,notes){
    // Place short links before long ones. Each arc reserves its own skyline.
    const links=[];
    for(const n of notes){
      const r=rows[n.row];
      if(n.tupletCount){
        const last=Math.min(n.i+n.tupletCount-1,r.bars[n.bar-r.start].notes.length-1);
        const group=notes.slice(n.index,n.index+last-n.i+1);
        if(group.length>1){
          const top=Math.max(...group.map(p=>p.top))+12;
          r.tuplets.push({a:n.x,z:group[group.length-1].x,top,count:n.tupletCount});
          group.forEach(p=>p.top=top+9);r.top=Math.max(r.top,top+9);
        }
      }
      if(n.tie&&n.index+1<notes.length)links.push([n.index,n.index+1,'tie']);
      if(n.slur>=2&&n.index+Number(n.slur)<=notes.length&&Number.isInteger(+n.slur))
        links.push([n.index,n.index+Number(n.slur)-1,'slur']);
    }
    links.sort((a,b)=>(a[1]-a[0])-(b[1]-b[0]));
    // Reserve spans, not just endpoints, to keep nested two-note slurs apart
    // without stair-stepping adjacent ties that meet at a single digit.
    const reserved=rows.map(()=>new Map());
    for(const [lo,hi,kind] of links){
      const first=notes[lo],last=notes[hi];
      for(let j=first.row;j<=last.row;j++){
        const r=rows[j],fromPrev=j!==first.row,toNext=j!==last.row;
        const left=fromPrev?(r.left??L)-1:first.last,right=toNext?r.edge-2:last.x;
        const inside=r.notes.filter(p=>p.index>=lo&&p.index<=hi);
        const start=fromPrev?inside[0].index-1:lo,end=toNext?inside[inside.length-1].index+1:hi;
        let layer=Math.max(...inside.map(p=>p.top));
        for(let k=start;k<end;k++)layer=Math.max(layer,reserved[j].get(k)||0);
        const base=layer+2;
        const h=fromPrev||toNext?8:Math.max(5,Math.min(12,(right-left)*.16));
        r.arcs.push({left,right,base,h,fromPrev,toNext,kind});
        r.top=Math.max(r.top,base+h+3);
        for(let k=start;k<end;k++)reserved[j].set(k,base+h+3);
      }
    }
  }

  function header(b,r){
    const y=r.baseline, tagY=r.meta?46:18;
    let parts='';
    if(b.metaWidth){
      const start=b.metaStart, available=b.metaRight-start;
      let xx=0, marks='';
      if(b.newKey){
        marks+=txt(xx,20,b.keyLabel,16,KEY,'start');
        xx+=width(b.keyLabel,16)+12;
      }
      if(b.newTempo){
        marks+=beatMark(xx,20,b.beat,b.bpm);
        xx+=36+width(b.bpm,16)+b.beat.length*5;
      }
      if(b.text)marks+=txt(xx,20,b.text,16,INK,'start',italic);
      const scale=Math.min(1,available/Math.max(1,xx+width(b.text,16)));
      parts+='<g transform="translate('+round(start)+' 3) scale('+round(scale)+' 1)">'+marks+'</g>';
    }
    const id=String(b.id),mark=b.mark?String(b.mark):'',ending=String(b.ending||'');
    const idWidth=width(id,14);
    let labels=b.longRest&&!mark&&!ending?txt(b.span/2,tagY,id,14,GREY):txt(3,tagY,id,14,GREY,'start');
    if(mark){
      const at=idWidth+13,sz=Math.max(1,Math.min(Math.max(19,width(mark,15)+8),b.span-at-3));
      const ms=Math.min(15,Math.max(7,(sz-5)/Math.max(.5,width(mark,1))));
      labels+='<g class="rehearsal">'+rectangle(at,tagY-15,sz,19,'fill="none" stroke="'+INK+'" stroke-width="1.3"')+txt(at+sz/2,tagY,mark,ms,INK)+'</g>';
    }
    if(+id>0&&+id%5===0&&!b.longRest&&b.span>idWidth+15){
      labels+='<g class="barNumber">'+rectangle(.5,tagY-14,idWidth+6,18,'rx="3" fill="none" stroke="'+GREY+'" stroke-width=".9"')+'</g>';
    }
    if(ending){
      labels+=txt(b.span-6,tagY,ending,16,INK,'end',italic);
      parts+=line(b.x+2,tagY+15,b.x+2,tagY+6)+line(b.x+2,tagY+6,b.x+b.span-2,tagY+6);
    }
    const attr=r.reference?'data-ref-bar="'+b.k+'" role="img"':'data-bar="'+b.k+'" role="button" tabindex="0"';
    parts+='<g '+attr+' aria-label="第 '+esc(id)+' 小节" '+(r.reference?'':'cursor="pointer" ')+'transform="translate('+round(b.x)+' 0)">'+
      rectangle(0,tagY-17,b.span,22,'fill="transparent"')+labels+'</g>';
    let a=b.x+1,z=b.x+b.span;
    if(b.double){
      parts+='<g class="doubleBar">'+(r.start===b.k?line(a,y-16,a,y+16):'')+line(a+5,y-16,a+5,y+16)+'</g>';a+=9
    }
    if(b.newMeter){parts+=meter(a,y,b.m);a+=meterW(b.m)}
    if(b.repeat_start){
      parts+=line(a+2,y-16,a+2,y+16,3.6)+line(a+8,y-16,a+8,y+16)+dot(a+14,y-5)+dot(a+14,y+5);
    }
    if(b.longRest&&b.k<b.longRest.last)return parts;
    if(b.repeat_end){
      parts+=line(z-2,y-16,z-2,y+16,3.6)+line(z-8,y-16,z-8,y+16)+dot(z-14,y-5)+dot(z-14,y+5);
      z-=18;
    }else if(b.final){
      parts+=line(z-2,y-16,z-2,y+16,3.6)+line(z-8,y-16,z-8,y+16);
    }else parts+=line(z,y-16,z,y+16);
    if(b.returnMeter)parts+=meter(z-meterW(b.returnMeter),y,b.returnMeter);
    return parts;
  }

  function noteSVG(b,n,r,underlines){
    const y=r.baseline,x=n.x,grace=n.d==='g', w=n.right-n.left;
    const tag=n.empty?'空小节':n.p==='R'?'休止':String(n.p);
    let parts='',prev=x;
    if(!b.longRest)n.slots.forEach((s,j)=>{
      const u=s.x,level=s.level;
      if(s.v==='-'){parts+=line(u-7,y,u+7,y,2.1);return}
      if(n.empty){
        parts+='<g class="emptyInput">'+txt(u,y+8,'＋',23,KEY)+'</g>';
        return;
      }
      if(j&&n.num)parts+=arc(prev,u,y-n.upper-1,8);
      prev=u;
      if(!j&&n.visibleSign)parts+=accidental(u-(n.visibleSign==='bb'?17:13.4),y-(grace?11:7),n.visibleSign);
      parts+=txt(u,y+(grace?1:9),s.v,grace?18:26,INK,'middle','font-family="Arial,Helvetica,sans-serif" font-weight="bold"');
      for(let i=0;i<s.dots;i++)parts+=dot(u+11.8+6*i,y-.4);
      for(let i=0;i<Math.abs(n.oct);i++){
        const cy=n.oct>0?y-(grace?16:15.5)-5.8*i:y+(grace?9:16)+4.2*level+6*i;
        parts+=dot(u,cy,2);
      }
      if(grace){
        const foot=y+13.3+Math.max(0,-n.oct)*6;
        parts+='<path d="M'+round(u)+' '+round(foot)+'v2.5q0 4 4 4h4" fill="none" stroke="'+INK+'" stroke-width="1.3"/>';
      }
      const group=Math.floor((s.time+b.pickup+1e-7)/b.step);
      underlines.push({x:u,level,group,dots:s.dots,grace});
    });
    if(!n.empty){
      let top=y-(grace?15:13)-Math.max(0,n.oct)*5.8;
      if(n.tr&&!n.trillSpan){parts+=txt(x,top-6,'tr',17,INK,'middle',italic);top-=18}
      if(n.staccato){
        parts+='<path d="M'+round(x-3.7)+' '+round(top-8)+'h7.4l-3.7 6Z" fill="'+INK+'"/>';
        top-=8;
      }
      if(n.tenuto){parts+=line(x-5,top-3,x+5,top-3,2.1);top-=6}
      if(n.accent){parts+=line(x-6,top-9,x+6,top-5,1.8)+line(x+6,top-5,x-6,top-1,1.8);top-=10}
      if(n.dyn)parts+=txt(x,y+r.low+14,n.dyn,Math.min(18,w/Math.max(1,width(n.dyn,1))),INK,'middle',italic);

    }
    const a=Math.max(0,b.longRest?b.x+1:n.left+1),from=y-r.top-1;
    const attr=r.reference?'class="refNote" data-ref-b="'+n.bar+'" data-ref-i="'+n.i+'"':
      'class="note" data-b="'+n.bar+'" data-i="'+n.i+'"';
    const role=r.reference?'role="img"':'role="button" tabindex="0" cursor="pointer"';
    return '<g '+attr+' data-num="'+esc(n.num)+'" data-oct="'+n.oct+'" data-sign="'+esc(n.visibleSign||'')+
      '" '+role+' aria-label="第 '+esc(b.id)+' 小节，第 '+(n.i+1)+' 项，'+esc(tag)+'">'+
      rectangle(a,from,Math.max(.1,(b.longRest?b.span:w)-2),r.height-from-5,'class="hitbox" rx="5" fill="transparent"')+
      '<g pointer-events="none">'+parts+'</g></g>';
  }

  function beams(slots,y){
    let out='';
    slots.forEach((s,i)=>{
      for(let k=1;k<=s.level;k++){
        const connects=v=>v&&v.level>=k&&v.group===s.group&&v.grace===s.grace;
        const prev=slots[i-1],next=slots[i+1];
        const l=connects(prev)?(s.x+prev.x)/2:s.x-(s.grace?6:7.8);
        const z=connects(next)?(s.x+next.x)/2:s.x+(s.grace?6:7.8)+6*s.dots;
        const h=y+9+4.2*k-(s.grace?7:0);
        out+=line(l,h,z,h,1.5);
      }
    });
    return out;
  }

  // Hairpins follow the actual width of the selected notes. Split long
  // gestures at line breaks without restarting a trill or the wedge angle.
  function ornaments(rows,notes){
    for(const r of rows){r.hairpins=[];r.trills=[];r.baseTop=r.top}
    for(const n of notes){
      for(const type of ['trill','wedge']){
        const tr=type==='trill';
        if(tr?!n.trillSpan:!n.wedge)continue;
        const amount=tr?n.trillSpan:n.wedgeSpan||1;
        const end=notes[Math.min(notes.length-1,n.index+amount-1)];
        for(let row=n.row;row<=end.row;row++){
          const r=rows[row],first=row===n.row,final=row===end.row;
          const left=first?Math.max(n.left+1,n.x-6):r.left??L;
          const right=final?Math.max(left+10,end.right-3):r.edge-3;
          const entries=tr?r.trills:r.hairpins;
          let lane=0;
          while(entries.some(e=>e.lane===lane&&left<e.right+2))lane++;
          const full=end.index-n.index+1;
          const from=first?0:(r.notes[0].index-n.index)/full;
          const to=final?1:(r.notes.at(-1).index+1-n.index)/full;
          entries.push({left,right,lane,first,from,to,up:n.wedge==='crescendo'})
        }
      }
    }
    for(const r of rows){
      r.trillRoom=18*Math.max(0,...r.trills.map(t=>t.lane+1));
      r.wedgeRoom=16*Math.max(0,...r.hairpins.map(t=>t.lane+1));
      r.top+=r.trillRoom+(r.annotation?19:0)
    }
  }
  function printOrnaments(r,y){
    let out='';
    for(const t of r.trills){
      let x=t.left,cy=y-r.baseTop-9-t.lane*18;
      out+='<g class="trill">';
      if(t.first){out+=txt(x,cy+4,'tr',17,INK,'start',italic);x+=15}
      const n=Math.max(0,Math.floor((t.right-x)/3.5));
      if(n>1){
        const step=(t.right-x)/n;
        let d='M'+round(x)+' '+round(cy);
        for(let i=0;i<n;i++)d+='q'+round(step/2)+' '+(i%2?4:-4)+' '+round(step)+' 0';
        out+='<path d="'+d+'" stroke="'+INK+'" stroke-width="1.8" fill="none"/>'
      }
      out+='</g>'
    }
    for(const t of r.hairpins){
      const sy=y+r.low+(r.dyn?20:0)+8+t.lane*16;
      const a=t.left,z=t.right,f=(t.up?t.from:1-t.from)*5,g=(t.up?t.to:1-t.to)*5;
      out+='<g class="hairpin '+(t.up?'crescendo':'diminuendo')+'">'+line(a,sy-f,z,sy-g,1.45)+line(a,sy+f,z,sy+g,1.45)+'</g>'
    }
    const words=r.notes.filter(n=>n.text);
    for(let k=0;k<words.length;k++){
      const n=words[k],limit=words[k+1]?.left??r.edge;
      const start=Math.max(r.left??L,Math.min(n.x-5,limit-width(n.text,16)-3));
      const scale=Math.min(1,(limit-start-1)/Math.max(1,width(n.text,16)));
      out+='<g class="expressionText" transform="translate('+round(start)+' '+round(y-r.top+13)+') scale('+round(Math.max(.1,scale))+' 1)">'+txt(0,0,n.text,16,INK,'start',italic)+'</g>'
    }
    return out
  }
  function rowSVG(r){
    const y=r.baseline=Math.ceil(27+r.top+(r.meta?28:0)+(r.ending?14:0));
    const height=r.height=Math.ceil(y+r.low+12+(r.dyn?20:0)+r.wedgeRoom+(r.reference&&r.bars.some(b=>b.removed)?18:0));
    let parts='',over=printOrnaments(r,y);
    for(const gap of r.grid?.gaps||[]){
      const x=gap.left*r.grid.units,z=gap.right*r.grid.units;
      parts+='<g class="noReference">'+txt((x+z)/2,y+4,gap.label,13,GREY)+line(z,y-13,z,y+13,1,GREY)+'</g>';
    }
    for(const b of r.bars){
      parts+=header(b,r);
      if(r.reference&&b.removed)parts+=txt(b.x+b.span/2,height-7,'原谱独有',13,'#916020');
      const underlines=[];
      for(const n of b.notes)parts+=noteSVG(b,n,r,underlines);
      over+=beams(underlines,y);
      if(b.longRest?.first===b.k){
        const last=r.bars[b.longRest.last-r.start];
        const x=b.x+b.prefix+8,z=last.x+last.span-last.suffix-8;
        over+='<g class="long-rest">'+txt((x+z)/2,y-10,last.k-b.k+1,19)+line(x,y,z,y,5)+
          line(x,y-8,x,y+8,1.8)+line(z,y-8,z,y+8,1.8)+'</g>';
      }
    }
    if(r.cue){
      const room=r.grid?(r.grid.gaps?.some(c=>c.left*r.grid.units>=r.edge-.01)?0:r.grid.units-r.edge):Infinity;
      if(room<meterW(r.cue)){
        // A tightly cropped scan may end right on the final barline.
        const size=.56;
        over+='<g transform="translate('+round(r.edge-meterW(r.cue)*size)+' '+(r.meta?41:13)+') scale('+size+')">'+meter(0,0,r.cue)+'</g>';
      }else over+=meter(r.edge,y,r.cue);
    }
    for(const {a,z,top,count} of r.tuplets){
      const mid=(a+z)/2,h=y-top, pad=count<10?7:11;
      over+=txt(mid,h+5,count,15,INK,'middle',italic);
      if(mid-a>pad)over+=line(a-2,h,mid-pad,h)+line(mid+pad,h,z+2,h)+line(a-2,h,a-2,h+5)+line(z+2,h,z+2,h+5);
    }
    for(const f of r.arcs){
      over+='<g class="'+f.kind+'">'+arc(f.left,f.right,y-f.base,f.h,f.fromPrev,f.toNext)+'</g>';
    }
    const scale=r.scale.toFixed(5),h=r.grid?Math.ceil(height*r.scale):height;
    const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+W+' '+h+'" width="100%" style="display:block;height:auto" font-family="Arial,Helvetica,PingFang SC,Microsoft YaHei,sans-serif">'+
      '<g transform="scale('+scale+' '+(r.grid?scale:'1')+')">'+parts+'<g pointer-events="none">'+over+'</g></g></svg>';
    const row={start:r.start,end:r.end,svg,height:h};
    if(r.grid){
      row.staff=r.grid.staff;row.columns=r.grid.columns;
      row.minWidth=Math.max(700,Math.min(2400,Math.ceil(r.grid.units*.8)));
    }
    return row;
  }
  function layout(score,links,edges,reference){
    const {bars,notes}=prep(score);
    if(bars.length)bars[bars.length-1].final=true;
    const rows=systems(bars,links,edges,reference);
    spans(rows,notes);ornaments(rows,notes);
    return rows.map(rowSVG);
  }
  global.notation3=Object.freeze({layout});
})(window);
