"""A4 numbered parts. HTML/SVG uses the standard library. Optional PDF via reportlab."""
import html
import math
import os
import re
from fractions import Fraction as F
from pathlib import Path

INK="#121b25"; TEAL="#075e63"; GREY="#465967"; LIGHT="#acc3c3"
W,H=595,842
L,R=34,561
XL=R-L
ROWS=8

def text(x,y,s,size=10,color=INK,align="middle",face="sans"):
    s=str(s)
    if any(ord(c)>127 for c in s):face="cn"
    ops.append(("text",x,y,s,size,color,align,face))
def line(a,b,c,d,width=.8,color=INK):
    ops.append(("line",a,b,c,d,width,color))
def dot(x,y,r=1.3,color=INK):
    ops.append(("dot",x,y,r,color))
def arc(x,x2,y,h=6,edge=''):
    ops.append(("arc",x,x2,y,h,edge))

def curve(x,X,y,h,edge):
    # Continue arcs at the upper tangent across a system boundary.
    d=X-x
    if edge=='out':return (x,y, x+.26*d,y-h, X-.53*d,y-h, X,y-h)
    if edge=='in':return (x,y-h, x+.53*d,y-h, X-.26*d,y-h, X,y)
    if edge=='through':return (x,y-h, x+.33*d,y-h, X-.33*d,y-h, X,y-h)
    return (x,y, x+.24*d,y-1.35*h, X-.24*d,y-1.35*h, X,y)

def sign(x,y,s,color=INK):
    def stroke(ax,ay,bx,by,weight):
        line(x+ax,y+ay,x+bx,y+by,weight,color)
    if s=='##':
        for k in (-1,1):
            stroke(-3.1,-3.1*k,3.1,3.1*k,1.35)
            for h in (-1,1):dot(x+3*h,y+k*3*h,1.23,color)
    elif s=='bb':
        sign(x-2.8,y,'b',color);sign(x+2.8,y,'b',color)
    elif s=='b':
        stroke(-1.8,-8,-1.8,4,1.05)
        stroke(-1.8,3.85,1.17,1.35,1.05)
        stroke(.92,1.61,2.02,-.3,1.40)
        stroke(2,-.12,1.78,-1.7,1.62)
        stroke(2.0,-1.39,.42,-2.18,1.26)
        stroke(.72,-2.18,-1.98,-1,1.0)
    elif s in ('#','n'):
        for k in (-1,1):
            stroke(1.65*k,-6+(4 if s=='n' and k==1 else 0),
                   1.65*k,6-(4 if s=='n' and k==-1 else 0),.88)
            r=3.6 if s=='#' else 1.8
            stroke(-r,2.1*k+.85,r,2.1*k-.85,1.4)

def meter_width(meter):
    return 27 if any(len(v)>1 for v in meter.split('/')) else 21

def show_tempo(b,x,y):
    """Draw the actual time unit; no installed music font needed."""
    beat=b['beat']
    flags=max(0,'whqestx'.index(beat[0])-2)
    ops.append(('head',x+3.4,y-2.2,beat[0] in 'wh'))
    if beat[0]!='w':
        line(x+6.3,y-3,x+6.3,y-14-.9*flags,.84,TEAL)
    for j in range(flags):
        y0=y-14-.9*flags+2.8*j
        line(x+6.3,y0,x+10,y0+3,1.35,TEAL)
        line(x+10,y0+2.6,x+10.4,y0+5,.9,TEAL)
    right=x+(12 if flags else 8)
    for _ in beat[1:]:
        dot(right+1.9,y-2.2,1.03,TEAL)
        right+=3.8
    value='= '+str(b['bpm'])
    text(right+3,y,value,11,TEAL,'start','bold')
    return right+7+6.4*len(value)

def show_meter(x,y,meter):
    a,b=meter.split('/')
    r=meter_width(meter)/2
    text(x+r,y-2,a,11,INK,"middle","bold")
    line(x+3.5,y,x+2*r-3.5,y)
    text(x+r,y+10,b,11,INK,"middle","bold")
    return x+2*r

def sig(b):
    alt={-2:'bb',-1:'b',1:'#',2:'##'}
    return ' '.join(alt[k]+str(i+1) for i,k in enumerate(b['key']) if k)
def meta(b,full=False):
    unit={'w':'全音符','h':'二分音符','q':'四分音符','e':'八分音符','s':'十六分音符','t':'三十二分音符','x':'六十四分音符'}
    k=b["beat"]
    desc='附点'*(len(k)-1)+unit[k[0]]
    return f"1 = {b['label']}  ({sig(b) or '无升降'})    {b['meter']}    {desc} = {b['bpm']}"
def escape(s):return html.escape(str(s))
def label_width(s):
    return sum(1 if ord(c)>127 else .58 for c in str(s))
def fit(s,limit,w):
    return min(limit,w/max(1,label_width(s)))
def annotate(b,prev):
    if prev is None:return ''
    parts=[]
    if any(b[k]!=prev[k] for k in ('label','signature','anchor')):
        b['_prior']={'key':prev['key']}
        b['_keywidth']=52+20*sum(bool(k or l) for k,l in zip(prev['key'],b['key']))
    if any(b[k]!=prev[k] for k in ('beat','bpm')):
        parts.append(meta(b).split('    ')[-1])
    return '   '.join(parts)
def slots(n,meter=None):
    if n['d']=='rest':
        # GB/T 46845 §6.3.7. A single silent bar needs ordinary zeros.
        if meter:
            count,den=map(int,meter.split('/'))
            if den==8 and count>=6 and count%3==0:
                return [(0,0,1)]*(count//3)
            if den>4:return [(0,den.bit_length()-3,0)]*count
        v=F(n['duration'])
        seq=[(0,0,0)]*int(v)
        remainder=v-int(v)
        for lev in range(1,5):
            if remainder>=F(1,2**lev):
                seq.append((0,lev,0));remainder-=F(1,2**lev)
        if remainder:raise ValueError("请拆记休止符")
        return seq
    d=n["d"]; q=d[0];dots=len(d)-1
    levels={'w':0,'h':0,'q':0,'e':1,'s':2,'t':3,'x':4,'g':2}
    if q not in 'hw' or 'tuplet' in n:
        return [(n['num'],levels[q],dots)]
    v=F(n['duration']);count=int(v)
    # GB/T 46845 §6.3.13.5. Preserve a single sounding attack while
    # showing separate compound beats tied at the printed digits.
    if meter in ('6/8','9/8','12/8') and v in (3,6) and not F(n['offset'])%F(3,2):
        return [(n['num'],0,1)]*int(v/F(3,2))
    if meter=='6/4' and v==6:
        return [(n['num'],0,0),('-' if n['num'] else 0,0,0),('-' if n['num'] else 0,0,0)]*2
    slots=[(n['num'],0,0)]+[('-' if n['num'] else 0,0,0)]*(count-1)
    if v-count:slots.append((n['num'],1,int(v-count==F(3,4))))
    return slots
def slot_width(n,dots,level,first):
    marks=max(len(n.get('sign','')),len(n.get('line_sign',''))) if first else 0
    return 20+5*dots+8*(level==0)+7*marks

def width(b):
    prefix=(meter_width(b['meter']) if b['_meter'] else 0)+10*b.get('repeat_start',False)
    if b.get('double'):prefix+=5
    suffix=(meter_width(b['_return']) if b.get('_return') else 0)+9*b.get('repeat_end',False)
    w=18+prefix+suffix
    for n in b["notes"]:
        for i,(d,level,dots) in enumerate(slots(n,b['meter'])):
            w+=slot_width(n,dots,level,i==0)
    return max(w,prefix+24+b.get('_keywidth',0)+6*len(b['_change'])+10*label_width(b.get('text','')),26+9*label_width(b.get('mark','')))

def key_text(b,x,y,prior=None):
    text(x,y,"1 =",11.6,TEAL,"start","bold");x+=21
    if len(b["label"])==2:
        sign(x+1,y-6,b["label"][1],TEAL);x+=6.4
    text(x,y,b["label"][0],12,TEAL,"start","bold");x+=14
    pairs=[]
    if prior:
        pairs+=[('n',i+1) for i,v in enumerate(prior['key']) if v and not b['key'][i]]
    pairs+=[({-2:'bb',-1:'b',1:'#',2:'##'}[k],i+1) for i,k in enumerate(b['key']) if k]
    if pairs:
        text(x,y,"(",11,TEAL,"start","bold");x+=8.5
        for alt,num in pairs:
            if len(alt)==2:x+=4
            sign(x,y-5,alt,TEAL);x+=4.6 if len(alt)==1 else 8.5
            text(x,y,num,11.4,TEAL,"start","bold");x+=12.4
        text(x-3,y,")",11,TEAL,"start","bold");x+=7
    return x
def header(score,b,n,total):
    text(L,45,score['title'],fit(score['title'],22,320),INK,"start","bold")
    text(R,31,score['part'],fit(score['part'],12,175),TEAL,"end","bold")
    cred=score.get('credit','')
    text(R,47,cred,fit(cred,9.5,170),GREY,'end')
    line(L,60,R,60,1.25,TEAL)
    # The bar renderer positions 1 directly above the first note.
    octave=(b['_root']-{'C':0,'D':2,'E':4,'F':5,'G':7,'A':9,'B':11}[b['label'][0]]-{'':0,'b':-1,'#':1}[b['label'][1:]])//12-1
    def spelling(name):
        m=re.fullmatch(r'([A-G])([#b]*)(-?\d*)',name)
        return m[2].replace('b','降').replace('#','升')+m[1]+m[3]
    t=f"中音 1 记谱 {spelling(b['anchor'])}    实音 {spelling(b['label'])}{octave}"
    text(R,81,t,fit(t,10,169),GREY,"end")
    line(L,793,R,793,.7,LIGHT)
    text(L,813,"临时变音在本小节同八度内有效。换调时按新标记演奏。",9,GREY,"start")
    text(R,813,f"{n}  /  {total}",10,TEAL,"end","bold")
def render_bar(b,x,w,y,idx,final,coords,bounds,per_page):
    a=x;z=x+w
    if b.get("mark"):
        text(x+1,y-33,"["+str(b["mark"])+"]",10,TEAL,"start","bold")
        x+=label_width(b["mark"])*10+10
    text(x+1,y-33,b["id"],9,GREY,"start","bold")
    if b.get('ending'):
        line(a+1,y-30,z-1,y-30);line(a+1,y-30,a+1,y-23)
        text(z-3,y-33,b['ending'],10,INK,"end","bold")
    x=a+2
    if b.get('double'):
        # Inside a row the previous bar already supplies the first stroke.
        if b['_first']:line(a,y-11,a,y+11)
        line(a+3.3,y-11,a+3.3,y+11)
        x+=5
    if b['_meter']:x=show_meter(x,y,b['meter'])
    if b.get("repeat_start"):
        line(x,y-11,x,y+11,2.5);line(x+3.5,y-11,x+3.5,y+11)
        for c in (-3,3):dot(x+7,y+c)
        x+=10
    if b.get('repeat_end'):
        line(z-1,y-11,z-1,y+11,2.5);line(z-4.5,y-11,z-4.5,y+11)
        for c in (-3,3):dot(z-8,y+c)
        z-=9
    elif final:
        line(z-4,y-11,z-4,y+11,.9);line(z-1,y-11,z-1,y+11,2.4);z-=3
    else:line(z,y-11,z,y+11)
    if b.get('_return'):
        z-=meter_width(b['_return'])
        show_meter(z,y,b['_return'])
    values=[]
    for n in b['notes']:
        for j,(d,level,dots) in enumerate(slots(n,b["meter"])):
            ww=slot_width(n,dots,level,j==0)
            values.append((n,j,d,level,dots,ww))
    scale=(z-x-8)/sum(v[-1] for v in values)
    if scale<.71:raise ValueError(f"第 {b['id']} 小节过密，请单独排版或改横向")
    pos=x+4;lines=[];unit={'w':4,'h':2,'q':1,'e':F(1,2),'s':F(1,4),'t':F(1,8),'x':F(1,16)}
    beat=unit[b['beat'][0]]*sum(F(1,2**j) for j in range(len(b['beat'])))
    # Choose beam groups from the meter, independent of the metronome rate.
    topnum,den=map(int,b["meter"].split('/'))
    if den==8 and topnum%3==0:beat=F(3,2)
    elif topnum in (2,3,4):beat=F(4,den)
    elif b["meter"]=='6/4':beat=F(3)
    for number,(n,j,d,level,dots,ww) in enumerate(values):
        signcode=(n.get('sign') or (n.get('line_sign','') if b['_first'] and not number else '')) if j==0 else ''
        u=pos+scale*(ww/2+3.5*len(signcode)-dots*2.5);pos+=ww*scale
        if number==0:
            changed=b.get('_prior')
            first_on_page=b['_first'] and idx%per_page==0
            s=b.get('text','')
            start=a+1
            if first_on_page:
                after=key_text(b,u-3.2,82,changed)+10
                show_tempo(b,after,82)
            elif changed:
                start=key_text(b,u-3.2,y-45,changed)+3
            if b['_change'] and not first_on_page:
                start=show_tempo(b,start if changed else u-3.2,y-45)
            if s:text(start,y-45,s,fit(s,10,max(1,a+w-start-2)),TEAL,"start","bold")
        if j==0:
            coords.append((idx,u,u,y))
            bounds.append([max(pos-ww*scale+1,u-10),min(pos-1,u+12)])
            if n.get('dyn'):text(u,y+(26 if per_page!=ROWS else 29),n['dyn'],12,INK,"middle","italic")
        else:
            bounds[-1][1]=min(pos-1,u+12)
            cur=coords[-1]
            if d not in (0,"-"):arc(cur[2],u,y-12-4*max(0,n['oct']))
            if d not in ('-',0):coords[-1]=(idx,cur[1],u,y)
        if d=='-':line(u-5,y,u+5,y,1.4);continue
        if signcode:sign(u-(12 if len(signcode)>1 else 9),y-4,signcode)
        grace=n['d']=='g'
        text(u,y+(2 if grace else 6),d,12 if grace else 18,INK,"middle","bold")
        for k in range(dots):dot(u+8+k*4.5,y-.2,1.25)
        octv=n['oct']
        for k in range(abs(octv)):
            dot(u,y-10.5-4.1*k if octv>0 else y+11+level*2.9+4.1*k-(4 if grace else 0))
        top=y-11-max(0,octv)*4.1
        if not j:
            if n.get('staccato'):
                for dz in range(6):
                    dx=(6-dz)*.38
                    line(u-dx,top-3+dz*.68,u+dx,top-3+dz*.68,.86)
                top-=5
            if n.get('tenuto'):line(u-3.6,top,u+3.6,top,1.45);top-=5
            if n.get('accent'):
                line(u-4,top-4,u+4,top-2,1.2);line(u+4,top-2,u-4,top,1.2);top-=7
            if n.get('tr') and not n.get('trillSpan'):text(u,top-5,"tr",12,INK,"middle","italic")
        if grace:
            # 7.5.2.1 short anterior grace, with an elbow under its two strokes.
            foot=y+10+4.1*max(0,-octv)
            line(u,foot,u,foot+2.8,.85)
            line(u,foot+2.8,u+1.4,foot+4.2,.85)
            line(u+1.4,foot+4.2,u+5.3,foot+4.2,.85)
        offset=F(n["offset"])
        if n['d']=='rest':
            # Group short zeros by the underlying metrical pulse.
            span=F(n["duration"])/len(values)
            offset+=j*span
        lines.append((u,level,offset//beat,dots,grace))
    for i,(u,level,group,dots,g) in enumerate(lines):
        for lev in range(1,level+1):
            lo=u-5.35;hi=u+5.35+4.5*dots;yy=y+6.7+2.9*lev-(4 if g else 0)
            if i and not g and not lines[i-1][4] and lines[i-1][1]>=lev and lines[i-1][2]==group:
                lo=(lines[i-1][0]+u)/2
            if i<len(lines)-1 and not g and not lines[i+1][4] and lines[i+1][1]>=lev and lines[i+1][2]==group:
                hi=(lines[i+1][0]+u)/2
            line(lo,yy,hi,yy,1)
def expression_lines(flat,coords,bounds,pages,per_page):
    """Use all printed slots of a sustained note, including extension strokes.
    Divide long spans at row and page boundaries without restarting the mark.
    """
    global ops
    for i,n in enumerate(flat):
        row,x,_,y=coords[i]
        if n.get('text'):
            ops=pages[row//per_page]
            a,z=bounds[i]
            size=fit(n['text'],9,z-a)
            text(min(max(x,a+size*label_width(n['text'])/2),z-size*label_width(n['text'])/2),
                 y-68,n['text'],size,TEAL)
        for key in ('wedgeSpan','trillSpan'):
            if key not in n:continue
            last=i+n[key]-1
            j=i
            while j<=last:
                r,_,_,baseline=coords[j]
                end=j
                while end<last and coords[end+1][0]==r:end+=1
                ops=pages[r//per_page]
                a,z=bounds[j][0],bounds[end][1]
                if key=='wedgeSpan':
                    # Leave a small opening at continuation boundaries.
                    low,high=(.36 if j!=i else 0),(1 if end==last else .7)
                    if n['wedge']=='diminuendo':
                        low,high=(1 if j==i else .7),(.36 if end!=last else 0)
                    for direction in (-1,1):
                        line(a,baseline+33+direction*low*3.4,z,baseline+33+direction*high*3.4,.85)
                else:
                    h=baseline-58
                    if j==i:
                        text(a,h+3,'tr',10,INK,'start','italic')
                        a+=10
                    if z>a:
                        count=2*max(1,round((z-a)/4))
                        for t in range(count):
                            dy=1.1 if t%2 else -1.1
                            line(a+(z-a)*t/count,h+dy,a+(z-a)*(t+1)/count,h-dy,1.05)
                j=end+1

def layout(score):
    from jianpu import pitch
    global ops
    rows=[];row=[];used=0;prev=None;flat=[];repeat=[]
    bars=[dict(b) for b in score['bars']]
    for b in bars:
        if b.get('repeat_start'):
            repeat.append(b['meter'])
            if b is bars[0]:b.pop("repeat_start")
        if b.get('repeat_end'):
            returning=repeat.pop() if repeat else bars[0]['meter']
            if returning!=b['meter']:b['_return']=returning
        b['_change']=annotate(b,prev)
        b['_root']=pitch(b['anchor'])[1]+score['transpose']
        b['_meter']=bool(prev is None or prev["meter"]!=b["meter"])
        b["_width"]=width(b)
        if row and (b.get('break_before') or used+b['_width']>XL*1.055 or len(row)==6):
            rows.append(row);row=[];used=0
        used+=b['_width'];row.append(b);prev=b;flat+=b['notes']
    rows.append(row)
    coords=[];bounds=[];pages=[];ends=[]
    # Short parts benefit from more white space between systems.
    expanded=any(n.get('text') or n.get('trillSpan') or n.get('wedge') for n in flat)
    per_page=6 if expanded else ROWS
    first=171 if expanded else 150
    count=min(per_page,len(rows))
    gap=min(122,(752-first)/max(count-1,1))
    baselines=[first+(i%per_page)*gap for i in range(len(rows))]
    for i,r in enumerate(rows):
        if not i%per_page:
            ops=[];pages.append(ops)
            header(score,r[0],len(pages),math.ceil(len(rows)/per_page))
        y=baselines[i]
        tw=sum(b['_width'] for b in r)
        span=min(XL,max(XL*.48,tw*1.65)) if i==len(rows)-1 else XL
        # When a new meter starts the next line, reserve space after
        # this line's barline for an advance indication, even across pages.
        upcoming=rows[i+1][0] if i+1<len(rows) else None
        if upcoming and upcoming['_meter']:
            span-=meter_width(upcoming['meter'])
            show_meter(L+span,y,upcoming['meter'])
        ends.append(L+span-1.6)
        x=L
        for b in r:
            b['_first']=b is r[0]
            w=span*b['_width']/tw
            render_bar(b,x,w,y,i,b is bars[-1],coords,bounds,per_page)
            x+=w
    assert len(coords)==len(flat)==len(bounds)
    if expanded:expression_lines(flat,coords,bounds,pages,per_page)
    for i,n in enumerate(flat):
        r,x,last,y=coords[i]
        if 'tuplet' in n:
            count,normal=n['tuplet']
            end=coords[i+count-1][1];center=(x+end)/2;h=y-27
            ops=pages[r//per_page]
            text(center,h+3,count,10,INK,"middle","italic")
            line(x,h,center-5,h);line(center+5,h,end,h)
            for u in (x,end):line(u,h,u,h+3)
        for kind in ("tie","slur"):
            if not n.get(kind):continue
            v=i+(1 if kind=='tie' else n['slur']-1)
            r2,u,_,_=coords[v]
            for rowid in range(r,r2+1):
                ops=pages[rowid//per_page]
                a=last if rowid==r else L-1
                z=u if rowid==r2 else ends[rowid]
                inside=[item for j,item in enumerate(flat[i:v+1],i) if coords[j][0]==rowid]
                offset=max(4*max(0,k["oct"])+6*sum(bool(k.get(f)) for f in ('accent','staccato','tenuto'))+12*bool(k.get('tr') and not k.get('trillSpan')) for k in inside)
                h=baselines[rowid]-12.7-offset
                if kind=='slur' and any(k.get('tie') or k.get('slur') for k in inside[1:-1]):h-=5
                edge='' if r==r2 else ('out' if rowid==r else 'in' if rowid==r2 else 'through')
                arc(a,z,h,5 if edge else max(3,min(8,(z-a)*.14)),edge)
    return pages

def svg(items):
    out=[f'<svg viewBox="0 0 {W} {H}" xmlns="http://www.w3.org/2000/svg">']
    for tag,*v in items:
        if tag=='text':
            x,y,s,sz,col,align,f=v
            out.append(f'<text x="{x}" y="{y}" font-size="{sz}" class="{f}" fill="{col}" text-anchor="{align}">{escape(s)}</text>')
        elif tag=='line':
            x,y,X,Y,w,col=v
            out.append(f'<line x1="{x}" x2="{X}" y1="{y}" y2="{Y}" stroke-width="{w}" stroke="{col}"/>')
        elif tag=='head':
            x,y,hollow=v
            fill='white' if hollow else TEAL
            out.append(f'<ellipse cx="{x}" cy="{y}" rx="3" ry="1.83" transform="rotate(-24 {x} {y})" stroke="{TEAL}" fill="{fill}" stroke-width="1.25"/>')
        elif tag=='dot':
            x,y,r,c=v;out.append(f'<circle cx="{x}" cy="{y}" r="{r}" fill="{c}"/>')
        else:
            x,y,a,b,c,d,X,Y=curve(*v)
            out.append(f'<path fill="{INK}" d="M{x} {y} C{a} {b} {c} {d} {X} {Y} C{c} {d+1.6} {a} {b+1.6} {x} {y}"/>')
    return ''.join(out)+'</svg>'

def pdf_export(pages,path,font,title):
    from reportlab.pdfgen.canvas import Canvas
    from reportlab.pdfbase import pdfmetrics
    from reportlab.pdfbase.ttfonts import TTFont
    from reportlab.pdfbase.cidfonts import UnicodeCIDFont
    fonts={'bold':'Helvetica-Bold','italic':'Times-BoldItalic','sans':'Helvetica'}
    choices=[font] if font else [Path('/System/Library/Fonts/STHeiti Light.ttc'),
        Path(os.environ.get('WINDIR','C:/Windows'))/'Fonts'/'simhei.ttf',
        Path('/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc')]
    for f in choices:
        if f.is_file():
            try:
                pdfmetrics.registerFont(TTFont('CN',str(f),subfontIndex=1 if f.name=='STHeiti Light.ttc' else 0))
                fonts['cn']='CN';break
            except Exception:
                if font:raise
    if 'cn' not in fonts:
        if font:raise ValueError("指定的字体不可用")
        pdfmetrics.registerFont(UnicodeCIDFont('STSong-Light'));fonts['cn']='STSong-Light'
        print("PDF uses non-embedded STSong-Light. Check Chinese glyphs or pass --font font.ttf.")
    c=Canvas(str(path),pagesize=(W,H))
    c.setTitle(title);c.setAuthor("")
    for page in pages:
        for tag,*v in page:
            if tag=='text':
                x,y,s,size,col,align,face=v
                c.setFillColor(col);c.setFont(fonts[face],size)
                {'middle':c.drawCentredString,'start':c.drawString,'end':c.drawRightString}[align](x,H-y,s)
            elif tag=='line':
                x,y,X,Y,width,col=v
                c.setStrokeColor(col);c.setLineWidth(width);c.line(x,H-y,X,H-Y)
            elif tag=='head':
                x,y,hollow=v
                c.saveState();c.translate(x,H-y);c.rotate(24)
                c.setStrokeColor(TEAL);c.setFillColor('#ffffff' if hollow else TEAL)
                c.setLineWidth(1.25);c.ellipse(-3,-1.83,3,1.83,stroke=1,fill=1)
                c.restoreState()
            elif tag=='dot':
                x,y,r,col=v;c.setFillColor(col);c.circle(x,H-y,r,stroke=0,fill=1)
            else:
                x,y,a,b,u,d,X,Y=curve(*v)
                p=c.beginPath();p.moveTo(x,H-y)
                p.curveTo(a,H-b,u,H-d,X,H-Y)
                p.curveTo(u,H-d-1.6,a,H-b-1.6,x,H-y)
                c.setFillColor(INK);c.drawPath(p,fill=1,stroke=0)
        c.showPage()
    c.save()

def export(score,dst,font=None):
    pages=layout(score)
    s='<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>'+escape(score["title"])+'</title>'
    s+='''<style>@page{size:A4;margin:0}body{margin:0;background:#e4ecec}svg{background:white;display:block;width:min(100%,210mm);margin:12px auto;font-family:Arial,"Microsoft YaHei","PingFang SC",sans-serif;break-after:page}.bold{font-weight:bold}.italic{font:bold italic 12px Georgia,serif}svg:last-child{break-after:auto}@media print{body{background:white}svg{margin:0;width:209.8mm;height:296.8mm}}</style>'''
    (dst/'score.html').write_text(s+''.join(svg(p) for p in pages)+'</html>',encoding='utf-8')
    try:pdf_export(pages,dst/"score.pdf",font,score["title"])
    except ImportError:print("ReportLab unavailable. Use score.html for print-to-PDF.")
