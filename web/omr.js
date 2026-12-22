/* Experimental, local-only staff sketch. Geometric detections are never a verified score. */
(function () {
  "use strict";
  function read(imageData, settings={}) {
    const {width:W,height:H,data}=imageData;
    const fail=message=>({bars:[],warnings:[message]});
    if(!Number.isInteger(W)||!Number.isInteger(H)||W<120||H<54||W*H>24000000||!data||data.length<4*W*H)return fail("分辨率过低或图像过大，建议使用宽 1800 像素的清晰谱页。");
    if(settings.clef && settings.clef!=="treble")return fail("试读只支持单声部高音谱号。");
    const bitmap=new Uint8Array(W*H),rows=new Uint32Array(H);
    for(let y=0,q=0;y<H;y++){
      let sum=0;
      for(let x=0;x<W;x++,q+=4){
        if(data[q+3]>120 && data[q]+2*data[q+1]+data[q+2]<852){
          bitmap[y*W+x]=1;sum++;
        }
      }
      rows[y]=sum;
    }
    const pixel=(x,y)=> x<0||y<0||x>=W||y>=H?0:bitmap[Math.round(y)*W+Math.round(x)]||0;
    const stripes=[];
    // Seek five sustained horizontal strokes at a common interline distance.
    for(let y=0;y<H;y++){
      if(rows[y]<W*.44)continue;
      const start=y;
      while(y+1<H&&rows[y+1]>=W*.44)y++;
      if(y-start<Math.max(2,W/175))stripes.push((y+start)/2);
    }
    const systems=[];
    for(let r=0;r+4<stripes.length;r++){
      const ys=stripes.slice(r,r+5);
      const t=ys[0],b=ys[4],s=(b-t)/4;
      if(s<5||s>W*.0625||ys.some((y,k)=>Math.abs(y-t-s*k)>Math.max(1,s*.095)))continue;
      let L=W,R=0,sustain=0;
      for(let x=0;x<W;x++){
        let covered=0;for(let y of ys)covered+=pixel(x,y);
        if(covered>=4){L=Math.min(L,x);R=x;sustain++}
      }
      if(R-L<W*.40||sustain<.64*(R-L)||R-L<13*s)continue;
      systems.push({t,b,s,L,R}); r+=4;
    }
    if(!systems.length)return fail("未找到清晰、水平的五条谱线。请校正倾斜、改用原始 PDF 或按原谱手动录入。");
    let sig=Number(settings.signature)||0,meter=settings.meter||'4/4';
    const changes=[];
    let misses=0;
    let bars=[];
    for(const {t,b,s,L,R} of systems){
      const top=Math.max(0,Math.floor(t-5.5*s)),bot=Math.min(H-1,Math.ceil(b+5.5*s));
      const stalks=[];
      for(let x=L;x<=R;x++){
        let y=top;
        while(y<=bot){
          if(!pixel(x,y)){y++;continue}
          const a=y;
          while(y<=bot&&pixel(x,y))y++;
          const z=y-1;
          if(z-a<2.32*s)continue;
          let p=stalks[stalks.length-1];
          if(p&&x<=p.r+1&&Math.abs(p.u-a)<.8*s&&Math.abs(p.v-z)<.8*s){
            p.r=x;p.u=Math.min(p.u,a);p.v=Math.max(p.v,z);p.x=(p.l+p.r)/2;
          } else stalks.push({l:x,r:x,x,u:a,v:z});
        }
      }
      // Separate vertical shafts from barlines by verifying an inclined elliptical
      // head near an endpoint. Compare against the white area outside either edge.
      function head(p,down,shift){
        const x=p.x+(down?.61:-.61)*s,nom=down?p.u+.1*s:p.v-.1*s;
        const k=Math.round(2*(b-nom)/s)+shift,y=b-k*s/2;
        let core=0,ring=0,space=0;
        for(let row of [-.32,-.26,-.2,-.14,.14,.2,.26,.32]){
          for(let col of [-.57,-.44,-.31,-.18,-.05,.05,.18,.31,.44,.57]){
            let d=(col/.67)**2+((row+.29*col)/.44)**2;
            const z=pixel(x+col*s,y+row*s);
            if(d<.46)core+=z;
            if(d>.65&&d<1.06)ring+=z;
          }
        }
        for(let a of [-1,1])for(let u of [.26,.38,.52,.65,.74,.81]){
          space+=pixel(x+a*s*.86,y+a*s*(u-.5));
          space+=pixel(x+a*s*(u-.5),y+a*s*.71);
        }
        let filled=core>17;
        let grade=(filled?core/36:ring/17)-space/33-Math.abs(nom-y)/s*.48;
        return {x,y,k,down,ring,core,space,grade,filled};
      }
      if(stalks.length>1200)return fail("竖线过多，无法可靠区分音符。请使用清晰的单页原谱。");
      const found=[],cuts=[L];
      for(const p of stalks){
        if(p.x<L+2.85*s||p.x>R-.26*s)continue;
        const cand=[true,false].flatMap(down=>[-1,0,1].map(z=>head(p,down,z)));
        const best=cand.sort((a,b)=>b.grade-a.grade)[0];
        if(best.grade>.54&&best.k>=-8&&best.k<=18&&(p.v-p.u)>=2.45*s){
          found.push({...best,p});
        }else if(Math.abs(p.u-t)<s*.18&&Math.abs(p.v-b)<s*.18&&p.r-p.l+1<.55*s){
          if(p.x>cuts[cuts.length-1]+s*2.25&&p.x>L+6.5*s&&p.x<R-2.45*s)cuts.push(p.x);
        }
      }
      cuts.push(R);
      // Remove thin horizontal rules. Restore vertical bridges at their intersections.
      const left=L+Math.round(2.86*s),sw=R-left+1,hh=bot-top+1;
      const ink=new Uint8Array(sw*hh);
      for(let y=top;y<=bot;y++){
        const k=(y-t)/s;
        const on=k>-.15&&k<4.15&&Math.abs(k-Math.round(k))<.078;
        for(let x=left;x<=R;x++){
          if(!pixel(x,y))continue;
          if(on){
            const f=t+Math.round(k)*s;
            const d=Math.max(1.6,s*.11);
            if(!(pixel(x,f-d)||pixel(x-1,f-d)||pixel(x+1,f-d))||!(pixel(x,f+d)||pixel(x-1,f+d)||pixel(x+1,f+d)))continue;
          }
          ink[(y-top)*sw+x-left]=1;
        }
      }
      const parts=[];
      for(let i=0;i<ink.length;i++)if(ink[i]){
        let x0=sw,x1=-1,y0=hh,y1=-1,count=0;
        const stack=[i];ink[i]=0;
        while(stack.length){
          const p=stack.pop(),x=p%sw,y=(p/sw)|0;
          x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);count++;
          for(let c=-1;c<=1;c++)for(let r=-1;r<=1;r++){
            const z=p+c+r*sw;
            if(x+c>=0&&x+c<sw&&ink[z]){ink[z]=0;stack.push(z)}
          }
        }
        if(count<Math.max(3,.024*s*s))continue;
        parts.push({x:(x0+x1)/2+left,y:(y0+y1)/2+top,l:x0+left,r:x1+left,a:y0+top,z:y1+top,
          w:(x1-x0+1)/s,h:(y1-y0+1)/s,den:count/((x1-x0+1)*(y1-y0+1))});
      }
      if(parts.length>3000)return fail("图像噪点过多，请上传清晰的黑白谱页。");
      function timing(n){
        if(!n.filled)return 'h';
        const {p,down}=n;
        const y=down?p.v:p.u, dir=down?-1:1;
        function columns(side){
          const counts=[];
          let hooks=0;
          for(const a of [.22,.37,.55,.71,.87]){
            const x=p.x+side*a*s;
            let levels=0,hook=false;
            for(let i=-Math.round(s*.15);i<2.18*s;i++){
              if(!pixel(x,y+dir*i))continue;
              const first=i;
              while(i<2.18*s&&pixel(x,y+dir*i))i++;
              const thickness=(i-first)/s;
              if(thickness<.26)continue;
              if(Math.abs(first/s-.76*levels)<.30)levels++;
              if(side===1&&Math.abs(first/s-1.65*a)<.43)hook=true;
            }
            counts.push(levels);
            if(hook)hooks++;
          }
          return Math.max(counts.sort((a,b)=>a-b)[2],hooks>=3?1:0);
        }
        return "qest"[Math.min(3,Math.max(columns(1),columns(-1)))];
      }
      // Interpret detached components by staff-relative position and dimensions.
      const dots=parts.filter(o=>o.w>=.16&&o.w<.48&&o.h>=.16&&o.h<.5&&o.den>.60);
      const signs=[];
      for(const o of parts){
        let k=2*(b-o.y)/s;
        if(o.h>2.54&&o.h<3.28&&o.w>.48&&o.w<1.21){
          if(o.w<.82)signs.push({...o,k,alter:''});
          else if(o.h<2.99||Math.abs(k-4)>.5)signs.push({...o,k,alter:'#'});
        }
        if(o.w>.58&&o.w<1.19&&o.h>2.10&&o.h<2.57&&o.den<.45)signs.push({...o,k:k-1.15,alter:'b'});
      }
      const rests=[];
      for(const o of parts){
        const k=2*(b-o.y)/s;
        if(o.x<L+s*4.3)continue;
        if(found.some(n=>Math.abs(n.x-o.x)<.94*s))continue;
        let d='';
        if(o.w>.89&&o.w<1.57&&o.h>.23&&o.h<.68&&o.den>.85&&k>4.23&&k<5.86)d=k<5?'h':'w';
        if(o.w>.81&&o.w<1.39&&o.h>2.87&&o.h<3.49&&o.den>.28&&o.den<.59&&Math.abs(k-4)<.4)d='q';
        if(o.w>.53&&o.w<1.31&&o.h>1.46&&o.h<2.16&&o.den>.12&&o.den<.44&&Math.abs(k-4)<.44)d='e';
        if(o.w>.93&&o.w<1.28&&o.h>1.84&&o.h<2.16&&o.den>.24&&o.den<.41&&Math.abs(k-3)<.22)d='e';
        if(o.w>.55&&o.w<1.08&&o.h>1.62&&o.h<2.23&&o.den>.13&&o.den<.31&&Math.abs(k-3)<.26
           &&parts.some(q=>Math.abs(q.x-o.x)<s*.58&&q.w>.36&&q.w<.75&&q.h<.81&&q.h>.44&&Math.abs(q.y-o.a)<s*.45))d='e';
        if(o.w>1.56&&o.w<2.34&&o.h>.75&&o.h<1.24&&o.den>.23&&o.den<.61&&Math.abs(k-Math.round(k))<.26){
          const cy=b-Math.round(k)*s/2;
          if(!pixel(o.x,cy-.17*s)&&!pixel(o.x,cy+.17*s)&&pixel(o.x-.71*s,cy-.14*s)&&pixel(o.x+.71*s,cy+.14*s)){
            found.push({x:o.x,y:cy,k:Math.round(k),d:'w'});continue;
          }
        }
        if(d)rests.push({x:o.x,d,rest:true});
      }
      const symbols=[...found,...rests].sort((a,b)=>a.x-b.x);
      for(let c=1;c<cuts.length;c++){
        const x0=cuts[c-1],x1=cuts[c];
        const list=symbols.filter(n=>n.x>x0&&n.x<x1);
        const first=list[0]?.x||x1;
        const info={};
        // Try only the canonical treble-staff order. A sign next to the first
        // note is a possible accidental, not evidence for a new key.
        const start=x0+(c===1?3.22:.3)*s;
        const prefix=signs.filter(o=>o.x>start&&o.x<first-.78*s&&o.x<start+10*s&&o.alter).sort((a,b)=>a.x-b.x);
        for(const [mark,layout] of [['#',[8,5,9,6,3,7,4]],['b',[4,7,3,6,2,5,1]]]){
          let count=0,last=start;
          for(const o of prefix){
            if(o.alter!==mark||Math.abs(o.k-layout[count])>.29)continue;
            if(o.x-last>(count?1.92:2.85)*s||(!count&&o.x>first-1.98*s))break;
            count++;last=o.x;
          }
          const proposed=count*(mark==='#'?1:-1);
          if(!count||proposed===sig||!bars.length&&sig!==0)continue;
          if(Math.sign(proposed)===Math.sign(sig)&&Math.abs(sig)>count)continue;
          info.signature=sig=proposed;
          changes.push('第'+(bars.length+1)+'小节疑似'+count+'个'+(sig>0?'升':'降')+'号');
        }
        // Stacked time digits in common engraved fonts. Limit to two supported
        // meters, and require a sustained vertical stroke in the lower 4.
        if(['4/4','2/4'].includes(meter)){
          const digits=parts.filter(o=>o.x>Math.max(x0,L+3.4*s)&&o.x<first-.8*s&&Math.abs(o.a-t)<s*.17&&o.w>1.08&&o.w<1.87&&o.h>3.62&&o.h<4.21);
          for(const v of digits){
            const stems=[0,1].map(m=>{
              let max=0;
              for(let x=v.l;x<=v.r;x++){
                let count=0;
                for(let k=1;k<20;k++)count+=pixel(x,t+2*m*s+k*.1*s);
                max=Math.max(count,max);
              }
              return max;
            });
            if(stems[1]<17||stems[0]<13)continue;
            const proposed=stems[0]>=17?'4/4':'2/4';
            if(proposed!==meter&&bars.length){
              info.meter=meter=proposed;
              changes.push('第'+(bars.length+1)+'小节疑似'+meter);
            }
            break;
          }
        }
        const order=(sig>0?'FCGDAEB':'BEADGCF').slice(0,Math.min(7,Math.abs(sig)));
        const active={};
        const notes=[];
        for(const n of list){
          if(n.rest){notes.push({p:'R',d:n.d});continue}
          const diatonic=30+n.k,letter="CDEFGAB"[diatonic%7],oct=Math.floor(diatonic/7);
          const sign=signs.filter(o=>o.x>Math.max(x0,L+4.66*s)&&Math.abs(n.k-o.k)<.42&&n.x-o.x>s*.83&&n.x-o.x<2.11*s).sort((a,b)=>b.x-a.x)[0];
          if(sign)active[n.k]=sign.alter;
          const alteration=active[n.k]??(order.includes(letter)?(sig>0?'#':'b'):'');
          let d=n.d||timing(n);
          const marked=dots.filter(o=>o.x<x1&&o.x-n.x>.78*s&&o.x-n.x<2.83*s&&Math.abs(o.y-n.y+(n.k%2===0?s/2:0))<.20*s).sort((a,b)=>a.x-b.x);
          let last=n.x;
          for(let j=0;j<Math.min(3,marked.length);j++){
            if(marked[j].x-last>(j===0?1.62:.86)*s)break;
            d+='.';last=marked[j].x;
          }
          notes.push({p:letter+alteration+oct,d});
        }
        if(!notes.length)misses++;
        const lo=Math.max(0,t-4.9*s),hi=Math.min(H,b+3.95*s);
        bars.push({...info,notes,bbox:[x0/W,lo/H,(x1-x0)/W,(hi-lo)/H]});
      }

    }
    if(!bars.some(bar=>bar.notes.some(n=>n.p!=="R")))return fail("发现谱线，但没有可靠的符头。请上传更清晰的高音谱号单声部乐谱，或手动录入。");
    const warnings=["实验读图草稿，请逐小节对照原谱核查音高、节奏、调号、拍号、临时变音和休止。","连线、连音组、连续多小节休止、力度、装饰音、奏法和反复需要人工补录。"];
    if(changes.length)warnings.push("本页草稿中"+changes.slice(0,7).join("，")+(changes.length>7?"等":"")+"，请核对。");
    if(misses)warnings.push("有 "+misses+" 处未读出音符，已保留空小节，请对照原谱补录。");
    return {bars,warnings};
  }
  window.omr3={read};
})();
