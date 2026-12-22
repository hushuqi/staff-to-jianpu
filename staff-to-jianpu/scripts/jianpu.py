"""Portable single-line rehearsal score. Inputs are explicit, resolved written pitches."""
import argparse
import json
import math
import re
import shutil
import subprocess
import sys
from fractions import Fraction as F
from pathlib import Path

LETTERS = "CDEFGAB"
NAT = (0, 2, 4, 5, 7, 9, 11)
ALT = {"bb": -2, "b": -1, "": 0, "#": 1, "##": 2}
SYMBOL = {-2: "bb", -1: "b", 0: "n", 1: "#", 2: "##"}
DUR = {"w":4, "h":2, "q":1, "e":F(1,2), "s":F(1,4), "t":F(1,8), "x":F(1,16), "g":0}
DYN = {"ppp":.32,"pp":.45,"p":.57,"mp":.69,"mf":.79,"f":.95,"ff":1.09,"fff":1.23,"sf":1.15,"sfz":1.2}
SETTINGS = "meter signature bpm beat anchor label"
SCORE = "title part transpose bars play credit " + SETTINGS
BAR = "id notes rest actual mark text repeat_start repeat_end ending break_before double " + SETTINGS
NOTE = "p d tuplet slur tie tr dyn staccato accent tenuto acc text wedge wedgeSpan trillSpan"

def require(ok, msg):
    if not ok:
        raise ValueError(msg)

def fields(d, keys):
    require(isinstance(d,dict), "应为 JSON 对象")
    extra = set(d)-set(keys.split())
    require(not extra, "无法识别的字段 "+str(sorted(extra)))

def duration(value):
    require(isinstance(value,str) and re.fullmatch(r'[whqestx]\.{0,3}|g',value), f"时值错误 {value}")
    return DUR[value[0]] * sum(F(1,2**i) for i in range(len(value)))

def pitch(name):
    m = re.fullmatch(r'([A-G])(bb|b|#|##)?(-?\d)', name)
    require(m, f"请写出含八度和实际升降的音名，收到 {name!r}")
    a, sign, o = m.groups()
    i = LETTERS.index(a)
    return 7*int(o)+i, 12*(int(o)+1)+NAT[i]+ALT[sign or ""]

def settings(s, shift):
    base, root = pitch(s["anchor"])
    label = s["label"]
    require(re.fullmatch(r'[A-G](?:b|#)?',label) and (pitch(label+"4")[1]-root-shift)%12==0,
            f"简谱 1={label} 与记谱中音 1={s['anchor']}、移调 {shift} 不符")
    sig=s["signature"]
    require(type(sig)==int and abs(sig)<=7, "调号应为 -7 至 7 的整数")
    order = ("FCGDAEB" if sig>=0 else "BEADGCF")[:abs(sig)]
    sign = 1 if sig>=0 else -1
    key=[]
    for i in range(7):
        o,k=divmod(base+i,7)
        key.append((o+1)*12+NAT[k]+sign*(LETTERS[k] in order)-root-NAT[i])
    require(all(v in SYMBOL for v in key), "请另选中音 1 或单独处理特殊调号")
    require(re.fullmatch(r'[1-9][0-9]?/(1|2|4|8|16|32)',s['meter']),"拍号须形如 4/4")
    nominal=F(s["meter"])*4
    unit=duration(s["beat"])
    require(unit>0 and (nominal/unit).denominator==1, "拍号与节拍单位不相容，混合拍须另行分组")
    require(isinstance(s["bpm"],(int,float)) and 0<s["bpm"]<=600, "速度必须大于零且不超过 600")
    return base,root,key,nominal,unit

class _Accidentals:
    """One written measure. Effective accidentals and courtesy reminders are separate."""

    def __init__(self, prior_changes):
        self.active = {}          # written diatonic pitch, including octave
        self.changed = set()      # alterations still in force at the barline
        self.warn = set(prior_changes)
        self.reminded = set()
        self.after_tie = set()

    def mark(self, n, letter, alteration, default, continuation, key_changed):
        name = letter % 7
        altered = alteration != default
        symbol = SYMBOL[alteration]
        current = self.active.get(letter, default)
        if continuation:
            # GB/T 46845 6.2.5.4 c–e. A tie carries its pitch, even across
            # several bars. Only layout knows whether this segment starts a row.
            n["sign"] = symbol if n.get("acc") or (key_changed and altered) else ""
            if n["index"] == 1 and altered and not n["sign"]:
                n["line_sign"] = symbol
            if altered:
                self.after_tie.add(letter)
        else:
            # 6.2.5.6 a–b. Remind on the first unaltered counterpart in
            # another octave, or nearby in the next bar. A key may itself
            # require a sharp or flat here, rather than a natural.
            remind = not altered and name in self.warn and letter not in self.reminded
            need = n.get("acc") or current != alteration or letter in self.after_tie or remind
            n["sign"] = symbol if need else ""
            self.after_tie.discard(letter)
            if n["sign"]:
                self.active[letter] = alteration

        if altered:
            self.changed.add(letter)
            self.warn.add(name)
            self.reminded = {p for p in self.reminded if p % 7 != name}
        else:
            self.changed.discard(letter)
            self.reminded.add(letter)
        return self.active.get(letter, default)

def convert(data):
    fields(data,SCORE)
    for req in ("title","part","transpose","bars",*SETTINGS.split()):
        require(req in data, "缺少 "+req)
    shift=data["transpose"]
    require(type(shift)==int and abs(shift)<=48, "transpose 为从记谱到实音的有符号半音数")
    state={k:data[k] for k in SETTINGS.split()}
    bars=[]; flat=[]; next_id=None
    accidentals = _Accidentals(())
    for raw in data['bars']:
        fields(raw,BAR)
        i=raw.get("id",next_id if next_id is not None else 1)
        require(type(i)==int and (next_id is None or i==next_id), f"小节号不连续，预期 {next_id}，收到 {i}")
        try:
            for k in state:
                if k in raw:state[k]=raw[k]
            base,root,key,nominal,unit=settings(state,shift)
            require(("rest" in raw) != ("notes" in raw),"填写 notes 或 rest 其中一个")
            require("rest" not in raw or (raw["rest"] is True and "actual" not in raw),"整小节休止用 rest=true，不完全小节逐音填休止")
            total=F(str(raw.get("actual",nominal)))
            require(0<total<=nominal, "实际拍长超出拍号")
            bar={**raw,**state,'id':i,'key':key,'total':str(total),'notes':[]}
            for k in ("repeat_start","repeat_end","break_before","double"):
                if k in bar:require(type(bar[k])==bool,k+" 应为布尔值")
            seq=raw.get("notes",[])
            if isinstance(seq,str):seq=seq.split()
            require(isinstance(seq,list), "notes 须为音符数组或空格分隔的字符串")
            pos=F(0); left=0; factor=F(1)
            # A key change can leave some of the seven degrees unaffected.
            stable = {d for d in range(7) if bars and bars[-1]["anchor"]==bar["anchor"]
                      and bars[-1]["key"][d]==key[d]}
            accidentals = _Accidentals(p % 7 for p in accidentals.changed if (p-base)%7 in stable)
            if raw.get("rest"):
                bar['notes']=[dict(p="R",d="rest",midi=0,num=0,oct=0,offset="0",duration=str(total),bar=i,index=1)]
                flat+=bar['notes'];pos=total
            for j,item in enumerate(seq,1):
                if isinstance(item,str):
                    a=item.split(":")
                    require(len(a)==2,"第 %d 项应形如 C4:q"%j)
                    item=dict(p=a[0],d=a[1])
                fields(item,NOTE)
                n={**item,'bar':i,'index':j,'offset':str(pos)}
                for k in ('staccato','accent','tenuto','tie','acc'):
                    if k in n:require(type(n[k])==bool,k+" 应为布尔值")
                if "text" in n:require(isinstance(n["text"],str),f"第 {j} 项 text 须为文字")
                if "wedge" in n:
                    require(n["wedge"] in ("crescendo","diminuendo"),f"第 {j} 项渐变类型无效")
                    n.setdefault("wedgeSpan",1)
                require("wedgeSpan" not in n or "wedge" in n,f"第 {j} 项 wedgeSpan 缺少 wedge")
                if "dyn" in n:require(n['dyn'] in DYN,"无法识别力度 "+str(n['dyn']))
                span=duration(n['d'])
                if 'tuplet' in n:
                    a,b=n['tuplet']
                    require(not left and type(a)==type(b)==int and 1<a<32 and 0<b<32,"连音组无效")
                    left=a;factor=F(b,a)
                if left:
                    require(0<span<2,"跨长时值或含倚音的连音组请单独处理")
                    span*=factor;left-=1
                n['duration']=str(span);pos+=span
                if n['p']=="R":
                    require(span and not any(n.get(k) for k in 'tie tr staccato accent tenuto acc slur'.split()),"休止符上的奏法需人工检查")
                    n.update(midi=0,num=0,oct=0)
                else:
                    letter,midi=pitch(n['p'])
                    require(0<midi+shift<=127, "实音超出 MIDI 范围")
                    octv,degree=divmod(letter-base,7)
                    alteration=midi-root-12*octv-NAT[degree]
                    require(alteration in SYMBOL,"超出重升降范围")
                    previous=flat[-1] if flat else None
                    continuation=bool(previous and previous.get("tie") and previous["p"]==n["p"])
                    effective=accidentals.mark(n,letter,alteration,key[degree],continuation,
                                               j==1 and degree not in stable)
                    back=previous["midi"] if continuation else root+12*octv+NAT[degree]+effective+shift
                    require(back==midi+shift,"简谱还原失败")
                    n.update(num=degree+1,oct=octv,midi=back)
                    if "tr" in n:
                        tr=pitch(n["tr"])[1]+shift
                        require(back<tr<=127,"tr 必须给出上方辅助音")
                        n["aux"]=tr
                flat.append(n);bar["notes"].append(n)
            require(not left,"连音组未写完")
            require(pos==total,f"合计 {pos} 个四分音符，期望 {total}")
            bars.append(bar);next_id=i+1
        except (ValueError,KeyError,TypeError,ZeroDivisionError) as exc:
            raise ValueError(f"第 {i} 小节 {exc}") from exc
    require(bars,"缺少小节")
    for idx,n in enumerate(flat):
        for key in ("wedgeSpan","trillSpan"):
            if key in n:
                length=n[key]
                require(type(length)==int and 1<=length<=len(flat)-idx,
                        f"第 {n['bar']} 小节第 {n['index']} 项 {key} 须为正整数且不能超过曲末")
        if n.get("tie"):
            require(idx+1<len(flat) and flat[idx+1]["midi"]==n["midi"]!=0 and n["d"]!="g" and flat[idx+1]["d"]!="g",
                    f"第 {n['bar']} 小节延音必须接同音")
        if "slur" in n:
            l=n['slur']
            require(type(l)==int and l>=2 and idx+l<=len(flat) and all(x['midi'] for x in flat[idx:idx+l]),
                    f"第 {n['bar']} 小节连奏跨度不合法")
            for x in flat[idx:idx+l-1]:x["legato"]=True
        if n["d"]=="g":
            require(idx+1<len(flat) and flat[idx+1]["midi"] and flat[idx+1]["bar"]==n["bar"], "倚音须紧靠同小节的主音")
    lookup={b["id"]:b for b in bars}
    repeat=any(b.get(k) for b in bars for k in ("repeat_start","repeat_end","ending"))
    require(not repeat or 'play' in data, "带反复或房子时请逐小节指定 play 演奏顺序")
    play=data.get("play",list(lookup))
    require(isinstance(play,list) and all(type(i)==int for i in play) and set(play)==set(lookup), "play 应包含全部且仅包含本谱小节号")
    require(not repeat or len(play)>len(bars),"反复尚未展开")
    return {**data,'bars':bars,'play':play}

def plan(score):
    byid={b['id']:b for b in score['bars']}
    t=0.; clicks=[]; events=[]; gain=DYN["mf"];tie=False; prev=None
    for ident in score['play']:
        b=byid[ident];unit=duration(b["beat"]);total=F(b["total"])
        scale=60/b["bpm"]/float(unit)
        pulse=F(0)
        if total<4*F(b['meter']) and ident==score['bars'][0]['id']:
            pulse=total%unit
        while pulse<total:
            clicks.append((t+float(pulse)*scale,pulse==0 and total==4*F(b["meter"])))
            pulse+=unit
        notes=b['notes'];j=0
        while j<len(notes):
            start=j
            while notes[j]["d"]=="g":j+=1
            n=notes[j];count=j-start
            dur=float(F(n["duration"]))*scale
            grace=min(.052,dur*.28/max(1,count))
            offset=t+float(F(n['offset']))*scale
            for k in range(start,j+1):
                n=notes[k]; dyn=n.get("dyn")
                if dyn and dyn not in ("sf","sfz"):gain=DYN[dyn]
                ev=dict(time=offset+(k-start)*grace,dur=grace if k<j else dur-grace*count,
                        midi=n['midi'],gain=DYN.get(dyn,gain),bar=ident,index=n["index"])
                for tag in ('staccato','accent','tenuto','legato'):
                    if n.get(tag):ev[tag]=True
                if n.get("aux"):ev['tr']=n["aux"]
                if tie:
                    require(events[-1]["midi"]==ev["midi"] and (ident==prev or ident==prev+1),
                            f"反复后第 {ident} 小节延音线需复核")
                    events[-1]['dur']+=ev['dur']
                    events[-1]['legato']=ev.get('legato',False)
                else:events.append(ev)
                tie=n.get("tie",False);prev=ident
            j+=1
        t+=float(total)*scale
    require(not tie,"末尾延音未接续")
    return events,clicks,t

def comparison_value(key, value):
    # A rehearsal label can be entered as 1 in a score or "1" in a text field.
    return str(value) if key in ("mark","ending") and type(value) in (int,float) else value

def differences(first, other):
    a,b=[{bar["id"]:bar for bar in s["bars"]} for s in (first,other)]
    changes=[]
    for id in sorted(set(a)|set(b)):
        if id not in a or id not in b:
            changes.append(dict(bar=id,missing="first" if id not in a else "other"));continue
        aa,bb=a[id],b[id]
        for k in sorted((set(aa)|set(bb))-{"notes","break_before"}):
            if comparison_value(k,aa.get(k))!=comparison_value(k,bb.get(k)):
                changes.append(dict(bar=id,field=k,first=aa.get(k),other=bb.get(k)))
        if aa["notes"]!=bb["notes"]:
            changes.append(dict(bar=id,field="notes",first=aa["notes"],other=bb["notes"]))
    for k in ("play","transpose","credit","part"):
        if first.get(k)!=other.get(k):changes.append(dict(field=k,first=first.get(k),other=other.get(k)))
    return changes

def read(p):
    return json.loads(p.read_text(encoding='utf-8-sig'))

def save(p,value):
    p.write_text(json.dumps(value,ensure_ascii=False,indent=2,allow_nan=False)+'\n',encoding="utf-8")

def self_test():
    import tempfile
    import engrave
    import practice
    root=Path(__file__).resolve().parents[1]
    for name in ("SKILL.md","assets/demo.json","assets/editor.html","agents/openai.yaml","references/format.md"):
        require((root/name).is_file(),"缺少文件 "+name)
    src=read(root/"assets"/"demo.json")
    score=convert(src);events,clicks,length=plan(score)
    assert [n['midi'] for n in score["bars"][0]["notes"]]==[63,65,67,68]
    assert score['bars'][2]['notes'][1]['sign']=='n'
    assert score['bars'][4]['key']==[0,0,0,1,0,0,0]
    assert len(clicks)==30 and math.isclose(length,22.5)
    assert any(e['bar']==7 and e['index']==3 and e['dur']==1.5 for e in events)
    assert len(engrave.layout(score))==1
    with tempfile.TemporaryDirectory() as temp:
        wav=Path(temp)/"test.wav"
        practice.write_wav(wav,events,clicks,length)
        test=practice.check_wav(wav,events,clicks)
        require(test['complete'] and test['counts']['notes']==24,"WAV 自检失败 "+str(test['counts']))
    src["bars"][0]["notes"].pop()
    try:convert(src)
    except ValueError as e:assert "合计" in str(e)
    else:raise ValueError("未检测到缺拍")
    from checks import regression
    regression()
    print("PASS staff-to-jianpu 3.0 | GB/T 46845-2025 | six-layer review | offline editor, project, flags | 8 bars | 30 clicks | 22.5 s | transposition, accidentals, tie, missing beat")

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("input",nargs="?",type=Path)
    p.add_argument("-o","--out",type=Path)
    p.add_argument("--self-test",action="store_true")
    p.add_argument("--compare",type=Path)
    p.add_argument("--source",type=Path,help="附入工程与离线编辑器的原谱 PDF、PNG、JPEG 或 WebP 文件")
    p.add_argument("--no-audio",action="store_true")
    p.add_argument("--check-only",action="store_true")
    p.add_argument("--font",type=Path,help="Chinese TrueType font for PDF")
    args=p.parse_args()
    if args.self_test:return self_test()
    if not args.input or not args.out:p.error("需要输入 JSON 和 -o 输出目录")
    import studio
    doc=read(args.input)
    data=studio.score_data(doc);score=convert(data)
    events,clicks,length=plan(score)
    delta=differences(score,convert(studio.score_data(read(args.compare)))) if args.compare else None
    dst=args.out
    require(not dst.exists() or (dst.is_dir() and not any(dst.iterdir())), "输出目录非空，请使用新的目录")
    if not args.check_only:
        project=studio.prepare(doc,args.source)
        questions=studio.questions(project)
        editor=studio.render(project)
    dst.mkdir(parents=True,exist_ok=True)
    save(dst/"input.json",data); save(dst/"ledger.json",score)
    save(dst/"timeline.json",dict(events=events,clicks=clicks,length=length))
    print(len(score['bars']),"bars,",len(clicks),"clicks,",round(length,3),"seconds")
    if delta is not None:
        save(dst/"differences.json",delta)
        save(dst/"comparison-files.json",dict(first=args.input.name,other=args.compare.name,groups=len(delta)))
        print("comparison groups:",len(delta))
    if args.check_only:return
    import engrave
    import review
    engrave.export(score,dst,args.font)
    pages=(dst/'score.html').read_text(encoding='utf-8').count('<svg ')
    if not args.no_audio:make_audio(dst,events,clicks,length)
    review.start(dst,pages,not args.no_audio,questions)
    save(dst/'project.jianpu.json',project)
    (dst/'editor.html').write_text(editor,encoding='utf-8')

def make_audio(dst,events,clicks,length):
    import practice
    wav=dst/"practice.wav"
    practice.write_wav(wav,events,clicks,length)
    qc=practice.check_wav(wav,events,clicks)
    save(dst/"audio-check.json",qc);print("WAV audit:",qc.get("counts"))
    exe=shutil.which("ffmpeg")
    if exe:
        mp3=dst/"practice.mp3"
        command=[exe,'-nostdin','-v','error','-n','-i',str(wav),'-c:a','libmp3lame','-b:a','160k',str(mp3)]
        if subprocess.run(command).returncode==0:
            check=dst/"decoded.wav"
            if subprocess.run([exe,'-nostdin','-v','error','-n','-i',str(mp3),'-c:a','pcm_s16le',str(check)]).returncode==0:
                result=practice.check_wav(check,events,clicks,lossy=True)
                save(dst/"mp3-check.json",result);print("MP3 audit:",result.get("counts"));check.unlink()
            else:print("MP3 decode failed, use WAV")
        else:print("MP3 export failed, use WAV")

if __name__=="__main__":
    try:main()
    except (ValueError,KeyError,TypeError,IndexError,OSError) as exc:
        sys.exit("ERROR: "+str(exc))
