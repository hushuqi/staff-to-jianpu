/* Offline single-part rehearsal renderer. Browser audio and file export share
   one 32 kHz PCM synthesizer, using the same pulse and note model as practice.py.
   The separate, unmodified lamejs library is needed only for MP3 export. */
(function () {
  'use strict';
  const SR = 32000, SIZE = 16384, TAU = 2 * Math.PI;
  const frames = t => Math.round(t * SR);
  const dyn = {ppp:.32,pp:.45,p:.57,mp:.69,mf:.79,f:.95,ff:1.09,fff:1.23,sf:1.15,sfz:1.2};
  function need(ok, msg) {if (!ok) throw new Error(msg);}
  function duration(d) {
    need(typeof d === 'string' && /^(?:[whqestx]\.{0,3}|g)$/.test(d), '请检查音符时值 ' + d);
    return d === 'g' ? 0 : 4 * (2 - 2 ** (1-d.length)) / 2 ** 'whqestx'.indexOf(d[0]);
  }
  function ratio(x) {
    const m = String(x).match(/^(\d+(?:\.\d+)?)(?:\/(\d+))?$/);
    const y = m && Number(m[1])/Number(m[2] || 1);
    need(y>0 && Number.isFinite(y), '拍号或实际拍长无效');
    return y;
  }
  function midi(name, shift) {
    if (name==='R') return 0;
    const m = /^([A-G])(bb|b|##|#)?(-?\d)$/.exec(name);
    need(m, '音名或八度有误 ' + name);
    const p = (Number(m[3])+1)*12 + [0,2,4,5,7,9,11]['CDEFGAB'.indexOf(m[1])] +
      ({b:-1,bb:-2,'#':1,'##':2}[m[2]] || 0) + shift;
    // Preserve timing without substituting a different audible pitch.
    return Number.isInteger(p) && p>0 && p<=127 ? p : 0;
  }
  // Parse resolved written pitches. Never apply the key signature a second time.
  function prepare(score, opt) {
    const rate = Number(opt.rate ?? 1), shift = Number(score.transpose ?? 0);
    need(rate > 0 && Number.isFinite(rate), '试听速度必须大于零');
    need(Array.isArray(score.bars) && score.bars.length, '请先录入乐谱');
    const ids = new Map();
    let meter = score.meter, beat = score.beat, bpm = score.bpm;
    let nextid = 1, slurred = 0, dynamic = dyn.mf;
    const bars = score.bars.map((bar,b)=>{
      const id = bar.id ?? nextid;
      nextid = id+1;
      need(!ids.has(id), '小节号重复 ' + id);
      ids.set(id,b);
      meter = bar.meter ?? meter; beat = bar.beat ?? beat; bpm = Number(bar.bpm ?? bpm);
      const nominal = 4*ratio(meter), actual = bar.actual==null ? nominal : ratio(bar.actual);
      const unit = duration(beat), scale = 60/(bpm*unit*rate), prefix = '第 '+id+' 小节';
      need(unit>0 && bpm>0 && Number.isFinite(scale) && scale>0 && nominal/unit<=256, prefix+'拍号或速度有误');
      const data = bar.rest ? [{p:'R',d:'rest'}] :
        typeof bar.notes==='string' ? bar.notes.trim().split(/\s+/).filter(Boolean) : bar.notes || [];
      const notes = [];
      let left=0, factor=1, elapsed=0, grace=0;
      for(let i=0;i<data.length;i++) {
        const token=data[i];
        let n=token;
        if (typeof token==='string') {const [p,d]=token.split(':'); n={p,d};}
        if (n.tuplet && !left) {
          const [a,r]=n.tuplet;
          if(Number.isInteger(a) && Number.isInteger(r) && a>=2 && a<=31 && r>0 && r<=31){
            left=a;factor=r/a;
          }
        }
        let len=bar.rest ? actual : duration(n.d);
        if (left) {len*=factor; left--;}
        const p=midi(n.p,shift);
        if (n.slur) slurred=Math.max(slurred,n.slur);
        if (n.dyn && dyn[n.dyn] && n.dyn!=='sf' && n.dyn!=='sfz') dynamic=dyn[n.dyn];
        const upper=n.tr && p ? midi(n.tr,shift) : 0;
        const tr=upper>p ? upper : 0;
        const item={b,i,midi:p,tr,tie:!!n.tie,legato:slurred>1,accent:!!n.accent,staccato:!!n.staccato,
          tenuto:!!n.tenuto,gain:dyn[n.dyn] || dynamic,at:elapsed*scale,dur:len*scale};
        if(slurred>0)slurred--;
        if(n.d==='g')grace++;
        else if(grace) {
          const step=Math.min(.052,item.dur*.28/grace);
          for(let g=0;g<grace;g++) {
            const z=notes[notes.length-grace+g];
            z.at=item.at+g*step;z.dur=step;
          }
          item.at+=grace*step;item.dur-=grace*step;grace=0;
        }
        notes.push(item);
        elapsed+=len;
      }
      // Empty bars and isolated grace notes take silent time. Underfull bars
      // retain their remaining silence, overfull bars keep every entered note.
      if (!elapsed) notes.push({b,i:0,midi:0,at:0,dur:actual*scale});
      return {id,notes,unit,scale,nominal,actual,length:Math.max(actual,elapsed)*scale};
    });
    const from = opt.from ?? 0, to = opt.to ?? bars.length-1;
    need(Number.isInteger(from)&&Number.isInteger(to)&&from>=0&&to<bars.length&&from<=to,'请检查试听的小节范围');
    let order=bars.map((_,i)=>i);
    if(opt.order && Array.isArray(score.play) && score.play.length){
      need(score.play.length<100000,'反复次数过多，请分段试听');
      // A broken route must not lose bars or reference nonexistent ones.
      const route=new Set(score.play);
      if(route.size===ids.size && bars.every(bar=>route.has(bar.id)))
        order=score.play.map(id=>ids.get(id));
    }
    const steps=[], notes=[], clicks=[];
    let t=0, preceding=null;
    for(const b of order) {
      if(b<from || b>to)continue;
      const bar=bars[b], {actual,nominal,unit,scale}=bar;
      need(bar.length>0 && t+bar.length <= 7200,'本次试听或导出超过两小时，请分段处理');
      if(opt.click!==false){
        let first=b===0 && actual<nominal ? actual%unit : 0;
        if(Math.abs(first-unit)<1e-7)first=0;
        for(let pos=first; pos<actual-1e-7; pos+=unit)
          clicks.push({start:frames(t+pos*scale),strong:pos===0 && actual===nominal});
      }
      for(const n of bar.notes) {
        if(!n.dur)continue;
        const start=frames(t+n.at), end=frames(t+n.at+n.dur);
        need(end>start,'时值太短，请降低速度');
        steps.push({start,b,i:n.i});
        need(steps.length<=300000,'音符数量过多，请分段处理');
        const prev=notes[notes.length-1];
        if(preceding?.tie && n.midi && preceding.midi===n.midi && prev && Math.abs(prev.end-start)<=1){
          prev.end=end;prev.legato=n.legato;
        }else{
          if(n.midi)notes.push({...n,start,end,linked:!!(prev?.legato && prev.end===start)});
        }
        preceding=n;
      }
      t+=bar.length;
    }
    need(t>0 && steps.length,'请选择有音符或休止的小节');
    if(opt.startAt){
      // Work in audio frames after expanding repeats, grace notes, tuplets
      // and ties. Keep the original beat grid, even on an offbeat entrance.
      const {b,i}=opt.startAt;
      const index=steps.findIndex(n=>n.b===b&&n.i===i);
      need(index>=0,'当前演奏顺序没有这个起点，请检查小节和反复设置');
      const offset=steps[index].start;
      const shiftStart=n=>({...n,start:n.start-offset});
      const remaining=notes.filter(n=>n.end>offset).map(n=>({
        ...n,start:Math.max(0,n.start-offset),end:n.end-offset,
        linked:n.start>offset&&n.linked
      }));
      return {notes:remaining,steps:steps.slice(index).map(shiftStart),
        clicks:clicks.filter(c=>c.start>=offset).map(shiftStart),length:frames(t)-offset};
    }
    return {notes,steps,clicks,length:frames(t)};
  }

  const tables=[], ticks=[];
  function table(k) {
    if(!tables[k]) {
      const weights=[1,.095,.196,.038].slice(0,k), scale=11900/weights.reduce((x,y)=>x+y);
      const out=tables[k]=new Float64Array(SIZE);
      for(let i=0;i<SIZE;i++){
        let y=0;for(let j=1;j<=k;j++)y+=weights[j-1]*Math.sin(TAU*i*j/SIZE);
        out[i]=scale*y;
      }
    }
    return tables[k];
  }
  function tick(strong) {
    const key=+strong;
    if(!ticks[key]) {
      const out=ticks[key]=new Float64Array(frames(.04));
      const f=strong?4600:3200, gain=strong?8600:6350;
      for(let j=0;j<out.length;j++) {
        const t=j/SR, phase=TAU*f*(t-15*t*t+160*t*t*t);
        const env=Math.min(1,t/.00045)*Math.exp(-142*t)*Math.min(1,(.04-t)/.004);
        out[j]=Math.round(gain*env*(.66*Math.sin(phase)+.34*Math.sin(phase*1.652)));
      }
    }
    return ticks[key];
  }
  function note(buf,offset,row) {
    const count=row.end-row.start;
    const n=row.staccato ? Math.max(1,Math.round(count*.52)) : row.tenuto||row.legato ? count :
      Math.max(1,count-Math.min(frames(.014),Math.round(count*.046)));
    const left=Math.max(0,offset-row.start),right=Math.min(n,offset+buf.length-row.start);
    if(right<=left)return;
    const leg=row.linked||row.legato;
    const attack=Math.min(Math.floor(n/5),frames(leg?.005:.012));
    const release=Math.min(Math.floor(n/5),frames(leg?.006:row.tenuto?.011:.024));
    const steady=row.accent?1.035:.93;
    const points=[[0,0],[attack,row.accent?1.24:1],[Math.min(Math.floor(n/3),attack+2200),steady],
      [Math.floor(n/2),steady*1.025],[n-release,steady*.975],[n,0]];
    const segments=row.tr ? 2*Math.max(1,Math.round((n/SR*12.4-1)/2))+1:1;
    let phase=0;
    for(let j=0;j<segments;j++){
      const a=Math.round(j*n/segments), b=Math.round((j+1)*n/segments);
      const pitch=j%2 ? row.tr : row.midi;
      const hz=440*2**((pitch-69)/12), step=hz*SIZE/SR;
      if(b>left && a<right) {
        const wave=table(Math.max(1,Math.min(4,Math.floor(.48*SR/hz))));
        for(let h=0;h<points.length-1;h++) {
          const [x,u]=points[h], [y,v]=points[h+1];
          const lo=Math.max(a,left,x),hi=Math.min(b,right,y);
          if(lo>=hi)continue;
          const delta=row.gain*(v-u)/(y-x);
          let amp=u*row.gain+delta*(lo-x),p=phase+step*(lo-a);
          for(let i=lo;i<hi;i++) {
            buf[i+row.start-offset]+=amp*wave[Math.floor(p)&(SIZE-1)];
            amp+=delta;p+=step;
          }
        }
      }
      if (b>=right)break;
      phase+=step*(b-a);
    }
  }
  function lower(list,test) {
    let lo=0,hi=list.length;
    while(lo<hi) {const mid=(lo+hi)>>1;if(test(list[mid]))lo=mid+1;else hi=mid;}
    return lo;
  }
  function pcm(plan,start,size) {
    const buf=new Float64Array(size), end=start+size;
    let i=lower(plan.notes,n=>n.end<=start);
    for(;i<plan.notes.length && plan.notes[i].start<end;i++)note(buf,start,plan.notes[i]);
    i=lower(plan.clicks,c=>c.start+frames(.04)<=start);
    for(;i<plan.clicks.length && plan.clicks[i].start<end;i++){
      const c=plan.clicks[i],sound=tick(c.strong),off=c.start-start;
      for(let j=Math.max(0,-off);j<Math.min(sound.length,size-off);j++)buf[j+off]+=sound[j];
    }
    const data=new Int16Array(size);
    for(let j=0;j<size;j++)data[j]=Math.max(-32767,Math.min(32767,buf[j]));
    return data;
  }
  function header(n) {
    const buf=new DataView(new ArrayBuffer(44));
    const put=(pos,s)=>{for(let i=0;i<s.length;i++)buf.setUint8(pos+i,s.charCodeAt(i));};
    put(0,'RIFF');buf.setUint32(4,n*2+36,true);put(8,'WAVEfmt ');buf.setUint32(16,16,true);
    buf.setUint16(20,1,true);buf.setUint16(22,1,true);buf.setUint32(24,SR,true);buf.setUint32(28,SR*2,true);
    buf.setUint16(32,2,true);buf.setUint16(34,16,true);put(36,'data');buf.setUint32(40,n*2,true);
    return buf;
  }
  async function render(score,opt={}) {
    const format=(opt.format || 'mp3').toLowerCase();
    need(format==='mp3'||format==='wav','导出格式须为 MP3 或 WAV');
    const plan=prepare(score,opt), total=plan.length+frames(.2);
    const mp3=format==='mp3';
    if(mp3)need(window.lamejs?.Mp3Encoder,'未加载 MP3 编码器，可使用 WAV');
    const encoder=mp3?new window.lamejs.Mp3Encoder(1,SR,192):null;
    const parts=mp3?[]:[header(total)],block=1152*16;
    let last=Date.now();
    opt.progress?.(0);
    for(let start=0;start<total;start+=block){
      if(opt.signal?.aborted)throw new Error('已取消音频导出');
      const data=pcm(plan,start,Math.min(total-start,block));
      parts.push(encoder?encoder.encodeBuffer(data):data);
      if(Date.now()-last>45){
        opt.progress?.((start+data.length)/total);
        await new Promise(resolve=>setTimeout(resolve,0));last=Date.now();
      }
    }
    if(encoder)parts.push(encoder.flush());
    const blob=new Blob(parts,{type:mp3?'audio/mpeg':'audio/wav'});
    opt.progress?.(1);return blob;
  }
  let ctx=null,active=null;
  function stop(){
    const s=active;if(!s)return;
    active=null;clearTimeout(s.timer);
    if(s.paused||ctx.state==='suspended'){
      for(const node of s.live)node.stop();
      s.bus.disconnect();return
    }
    const now=ctx.currentTime;
    s.bus.gain.setValueAtTime(1,now);
    s.bus.gain.linearRampToValueAtTime(0,now+.009);
    for(const node of s.live)node.stop(now+.01);
    if(!s.live.size)s.bus.disconnect();
  }
  async function setPaused(value){
    const s=active;
    if(!s||!ctx||ctx.state==='closed')return false;
    if(value){
      s.paused=true;clearTimeout(s.timer);
      await ctx.suspend();
    }else{
      await ctx.resume();
      if(active!==s)return false;
      s.paused=false;s.pump?.();
    }
    return active===s;
  }
  function perform(plan,opt){
    if(!ctx||ctx.state==='closed'){
      const Audio=window.AudioContext||window.webkitAudioContext;
      need(Audio,'浏览器未启用 Web Audio，仍可导出音频');
      ctx=new Audio();
    }
    const s=active={live:new Set(),bus:ctx.createGain(),timer:null};
    s.bus.connect(ctx.destination);
    function start(){
      if(s!==active)return;
      const short=plan.length<=12*SR;
      let origin=ctx.currentTime+.05,queued=0,prior=-1,priorPass=-1;
      function enqueue(at,offset,count,loop){
        const buffer=ctx.createBuffer(1,count,SR), out=buffer.getChannelData(0), data=pcm(plan,offset,count);
        for(let i=0;i<count;i++)out[i]=data[i]/32768;
        const node=ctx.createBufferSource();
        node.buffer=buffer;node.loop=loop;node.connect(s.bus);
        node.onended=()=>{s.live.delete(node);node.disconnect();if(active!==s&&!s.live.size)s.bus.disconnect();};
        s.live.add(node);node.start(at);
      }
      if(short)enqueue(origin,0,plan.length,!!opt.loop);
      function pump(){
        if(active!==s||s.paused)return;
        const elapsed=Math.floor((ctx.currentTime-origin)*SR);
        if(!opt.loop&&elapsed>=plan.length){
          active=null;if(!s.live.size)s.bus.disconnect();opt.onend?.();return;
        }
        // Keep scheduling bounded for long scores. Resume at the current buffer
        // position if a backgrounded tab is woken after the scheduled horizon.
        if(!short){
          if(queued<elapsed)queued=elapsed+frames(.03);
          while(queued<elapsed+5*SR && (opt.loop||queued<plan.length)){
            const offset=queued%plan.length,count=Math.min(2*SR,plan.length-offset);
            enqueue(origin+queued/SR,offset,count,false);
            queued+=count;
          }
        }
        if(elapsed>=0){
          const frame=elapsed%plan.length,pass=Math.floor(elapsed/plan.length);
          const idx=lower(plan.steps,x=>x.start<=frame)-1;
          if(idx>=0 && (idx!==prior || pass!==priorPass)){
            const step=plan.steps[idx];prior=idx;priorPass=pass;opt.onstep?.(step.b,step.i);
          }
        }
        if(s===active)s.timer=setTimeout(pump,16);
      }
      s.pump=pump;pump();
    }
    if(ctx.state==='running')return start();
    return ctx.resume().then(start,err=>{if(s===active){stop();throw err;}});
  }
  function play(score,opt={}){stop();return perform(prepare(score,opt),opt);}
  function tap(pitch) {
    stop();
    if(!pitch)return;
    need(Number.isInteger(pitch)&&pitch>0&&pitch<=127,'请检查音高');
    const length=frames(.34);
    return perform({notes:[{midi:pitch,start:0,end:length,gain:.79}],steps:[],clicks:[],length},{});
  }
  window.music3={play,stop,tap,render,setPaused};
})();
