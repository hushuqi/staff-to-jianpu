"""Six-layer rehearsal review. Offline only. Collect evidence, never fabricate a second reading."""
import argparse
import hashlib
import json
import sys
from fractions import Fraction as F
from itertools import zip_longest
from pathlib import Path
from urllib.parse import urlparse
from jianpu import comparison_value, convert, pitch, plan, read, require, save
from studio import score_data

ROOT = Path(__file__).resolve().parents[1]
GB = "45d0bcf7d72a6bfc3e7909846e73bad330427775c1916dc31f0fe47f9f23a995"
LAYERS = ("独立识谱", "逐音逐拍交叉比对", "音高、移调与节奏计算", "网上同版同声部核验",
          "GB/T 46845—2025 谱面检查", "成品回读、逐页查看与试听")
NAMES = {"AB":"首稿 ↔ 复读稿", "AF":"首稿 ↔ 成品记录", "AU":"首稿 ↔ 指定参考",
         "FU":"成品记录 ↔ 指定参考", "FW":"成品记录 ↔ 网上同版谱", "FR":"成品记录 ↔ 版面回读"}
def digest(path):
    h = hashlib.sha256()
    with path.open('rb') as f:
        for block in iter(lambda: f.read(131072), b''):
            h.update(block)
    return h.hexdigest()

def standard_ok():
    return digest(ROOT / 'references/GBT-46845-2025.pdf') == GB

def template():
    return {
        "first": {"file":"","reader":"","independent":False},
        "second":{"file":"","reader":"","independent":False},
        "source":{"name":"","bars":[],"note":""},
        "reference":{"name":"","file":""},
        "web":{"mode":"unverified","url":"","scope":"","file":""},
        "gb":{"pages":[],"note":""},
        "final":{"pages":[],"readback":"","note":"","listened":"","no_audio_reason":""},
        "decisions":{}, "questions":[]
    }

def start(dst, pages, audio, questions=()):
    # Only the fixed deliverables are assessed here, not later edits in the app.
    files = [p for p in dst.iterdir() if p.is_file()]
    save(dst/'build.json',dict(version="3.0",pages=pages,audio=audio,
                               sha256={f.name:digest(f) for f in sorted(files)}))
    form=template()
    form['questions']=list(questions)
    save(dst/'review.json',form)
    return run(dst)

def backcheck(score):
    """Read printed degree/octave/sign state back into sounding MIDI and recompute rational time."""
    previous = None
    count = 0
    for b in score["bars"]:
        root = pitch(b["anchor"])[1] + score["transpose"]
        pos, left = F(0), 0
        active = {}
        for n in b["notes"]:
            place = "第 %s 小节第 %s 项" % (b['id'],n['index'])
            require(pos == F(n["offset"]),place+" 起点不符")
            token = n["d"]
            if token=="rest": span = 4*F(b["meter"])
            elif token=="g": span = F(0)
            else:
                span = F(4,2**"whqestx".index(token[0])) * (2-F(1,2**(len(token)-1)))
            if "tuplet" in n:
                left, normal = n["tuplet"]
                ratio = F(normal,left)
            if left:
                span *= ratio
                left -= 1
            require(span==F(n["duration"]),place+" 时值反算不符")
            pos += span
            if n["num"]:
                k = n["num"]-1
                addr = (k,n['oct'])
                base = root+12*n["oct"]+(0,2,4,5,7,9,11)[k]
                if n.get("sign"):
                    active[addr] = {"bb":-2,"b":-1,"n":0,"#":1,"##":2}[n['sign']]
                if previous and previous.get("tie") and not n.get("sign"):
                    sounding = previous["midi"]
                    require(n['p']==previous['p'],place+" 延音音名变化，请人工复核")
                else:
                    sounding = base+active.get(addr,b["key"][k])
                require(sounding==n["midi"]==pitch(n["p"])[1]+score["transpose"],place+" 音高反算不符")
            else:
                require(n["p"]=="R" and n["midi"]==0,place+" 休止标记错误")
            previous = n
            count += 1
        require(not left and pos==F(b["total"]),"第 %s 小节拍数不符" % b["id"])
    return count

def diff(a,b,pair,partial=False):
    """Keep both actual offsets, durations, spellings and expressive marks for each mismatch."""
    rows = []
    def add(bar, index, field, x, y):
        if x==y: return
        row = dict(pair=pair,bar=bar,index=index,field=field,left=x,right=y)
        tag = hashlib.sha256(json.dumps(row,sort_keys=True).encode()).hexdigest()[:10]
        row["id"]=f"{pair}-{bar}-{index}-{tag}"
        rows.append(row)
    for k in ("part","transpose","play"):
        if k!="play" or not partial: add("全曲",0,k,a[k],b[k])
    aa,bb=({v["id"]:v for v in score["bars"]} for score in (a,b))
    for i in sorted(set(bb) if partial else set(aa)|set(bb)):
        if i not in aa or i not in bb:
            add(i,0,"小节",i in aa,i in bb)
            continue
        def header(v):
            return {k:comparison_value(k,v[k]) for k in v if k not in ("notes","break_before","actual","id","rest","key")}
        def event(v):
            if not v:return None
            return {k:x for k,x in v.items() if k not in ("bar","index","legato","line_sign","acc","sign","aux")}
        add(i,0,"小节属性",header(aa[i]),header(bb[i]))
        for j,(x,y) in enumerate(zip_longest(aa[i]['notes'],bb[i]['notes']),1):
            add(i,j,"音符或休止",event(x),event(y))
    return rows

def filled(x):
    return isinstance(x,str) and bool(x.strip())

def spans(numbers):
    ids = sorted(set(numbers))
    if not ids: return "无"
    pieces = []
    lo=hi=ids[0]
    for n in ids[1:]+[None]:
        if n is not None and n==hi+1:
            hi=n
        else:
            pieces.append(str(lo) if lo==hi else f"{lo}–{hi}")
            lo=hi=n
    return "、".join(pieces)

def flags(score):
    out={}
    linked=set()
    hairpins=set()
    trills=set()
    notes=[n for bar in score["bars"] for n in bar["notes"]]
    for i,n in enumerate(notes):
        span=max(2 if n.get("tie") else 0,n.get("slur",0))
        if span:linked.update(v["bar"] for v in notes[i:i+span])
        for key,covered in (("wedgeSpan",hairpins),("trillSpan",trills)):
            if n.get(key):covered.update(v["bar"] for v in notes[i:i+n[key]])
    for b in score["bars"]:
        def add(key):out.setdefault(key,[]).append(b["id"])
        if any(n.get('sign') or n.get('line_sign') for n in b['notes']):add("6.2.5 变音及提示")
        if b["id"] in linked:add("6.3.9 / 7.10 延音及连奏")
        if b["id"] in hairpins:add("渐强、渐弱及续接")
        if b["id"] in trills:add("颤音波线及续接")
        if b.get("double"):add("双小节线")
        if b.get("text") or any(n.get("text") for n in b["notes"]):add("演奏提示")
        if any(n.get("tuplet") for n in b['notes']):add("6.3.12 连音组")
        if any(not n["num"] for n in b['notes']):add("6.3.7 休止")
        if any(n["d"]=="g" or n.get("tr") for n in b["notes"]):add("7.5 装饰音")
        if any("." in n["d"] for n in b["notes"]):add("6.3.8 附点")
        if any(any(n.get(k) for k in ("dyn","staccato","tenuto","accent")) for n in b["notes"]):add("7.3 / 7.9 力度及发音")
        if F(b["total"])!=4*F(b["meter"]):add("不完全小节")
        if b is score["bars"][0] or any(b[k]!=prev[k] for k in ("meter","anchor","signature","label","bpm","beat")):
            add("调号、拍号或速度起点")
        if b.get('ending') or b.get('repeat_end') or b.get('repeat_start'):add("反复与房子")
        prev=b
    return {k:spans(v) for k,v in out.items()}

def evaluate(dst):
    build=read(dst/"build.json")
    r=read(dst/"review.json")
    require(build["version"] in ("2.0","3.0") and type(build["pages"])==int and build["pages"]>0,"生成清单无效")
    required={"input.json","ledger.json","timeline.json","score.html"}
    if build["audio"]: required.update(("practice.wav","audio-check.json"))
    hashes=build["sha256"]
    require(required<=set(hashes),"缺少生成文件的摘要")
    for name,h in hashes.items():
        p=dst/name
        require(Path(name).name==name and p.is_file() and digest(p)==h, "生成后文件改变或缺失，请在新目录重建 "+name)
    f=convert(score_data(read(dst/"input.json")))
    require(f==read(dst/"ledger.json"),"转换记录与输入不匹配")
    events,clicks,seconds=plan(f)
    timeline=read(dst/"timeline.json")
    require(events==timeline["events"] and clicks==list(map(tuple,timeline["clicks"])) and seconds==timeline["length"],"演奏时间表不符")
    ids={b["id"] for b in f["bars"]}
    count=backcheck(f)
    pages=list(range(1,build["pages"]+1))
    problems=[]; limits=[]; layers=[]; comparisons={}; changes=[]
    def issue(i,txt):problems.append(f"第 {i} 层 · {txt}")
    def limit(i,txt):limits.append(f"第 {i} 层 · {txt}")
    def layer(i,detail):
        found=lambda items:any(s.startswith(f"第 {i} 层") for s in items)
        state="待确认" if found(problems) else "核验有限" if found(limits) else "已核对"
        layers.append(dict(layer=i,name=LAYERS[i-1],status=state,detail=detail))
    files=[]; evidence={}
    def load(key,path):
        if not path:return None
        require(filled(path),"记录路径应为文件名")
        file=(dst/path).resolve()
        require(file.is_file(),key+" 文件不存在")
        require(not any(file.samefile(p) for p in files),key+" 不能与其他证据共用文件")
        require(not any((dst/n).exists() and file.samefile(dst/n) for n in ("input.json","ledger.json","project.jianpu.json")),
                "请保留独立记录，不能复用输出副本")
        files.append(file)
        evidence[key]=digest(file)
        s=convert(score_data(read(file)))
        plan(s)
        return s
    def compare(pair,x,y,partial=False):
        if x is None or y is None:return
        rows=diff(x,y,pair,partial)
        changes.extend(rows)
        comparisons[pair]=dict(name=NAMES[pair],count=len(rows),bars=spans(b["id"] for b in y["bars"]))
        for row in rows:
            action=r["decisions"].get(row["id"],"")
            if filled(action) and pair!="FR":row["decision"]=action
    a,b=r["first"],r["second"]
    first=load("A",a["file"]);second=load("B",b["file"])
    if not first:issue(1,"缺少保留的首稿")
    if not second:limit(1,"缺少第二份独立识谱")
    if any(s and {b["id"] for b in s["bars"]}!=ids for s in (first,second)):
        limit(1,"读谱记录未覆盖全部对应小节")
    if not (all(v["independent"] is True and filled(v["reader"]) for v in (a,b)) and
            a["reader"].strip()!=b["reader"].strip()):
        limit(1,"双人或双 Agent 盲读未证实")
    src=r["source"]
    coverage=set()
    for lo,hi in src["bars"]:
        require(type(lo)==type(hi)==int and min(ids)<=lo<=hi<=max(ids),"原谱核对范围无效")
        coverage.update(range(lo,hi+1))
    if not filled(src['name']) or not filled(src["note"]):issue(1,"原谱名称、页码及回查依据未记全")
    if ids!=coverage:issue(1,"未回查原谱的小节 "+spans(ids-coverage))
    layer(1,f"{src['name'] or '未登记原谱'} · 已回查小节 {spans(coverage)} · {a['reader'] or '未登记'} / {b['reader'] or '未登记'} · {src['note'] or '待补充原谱核查说明'}")
    ref=r["reference"]
    u=load("U",ref['file'])
    if bool(u)!=filled(ref["name"]):issue(2,"指定参考的名称或逐小节记录缺失")
    compare("AB",first,second);compare("AF",first,f);compare("AU",first,u);compare("FU",f,u)
    if not second or not first:limit(2,"两次识谱无法完整比对")
    def unresolved(i,pairs):
        open_rows=[x for x in changes if x['pair'] in pairs and 'decision' not in x]
        if open_rows:issue(i,f"有 {len(open_rows)} 处未解决差异，见下表")
    unresolved(2,("AB","AF","AU","FU"))
    layer(2,"指定参考 · "+(ref["name"] or "未提供")+"。逐项结果见版本比对。")
    layer(3,f"{len(ids)} 小节，{count} 项音符及休止，{len(clicks)} 次节拍，{seconds:.3f} 秒。已核算起点、时值、移调和数字回算。")
    w=r["web"];mode=w["mode"]
    require(mode in ("same","partial","other","offline","unavailable","unverified"),"未知联网核验模式")
    if mode!="same":limit(4,"未取得整曲同版同声部的独立核验")
    if not filled(w["scope"]):limit(4,"未记录检索范围或限制原因")
    if mode in ("same","partial","other"):
        url=urlparse(w["url"])
        if url.scheme not in ("https","http") or not url.hostname:issue(4,"缺少实际来源链接")
    if mode in ("same","partial"):
        online=load("W",w["file"])
        if not online:limit(4,"缺少网上分谱逐小节记录")
        else:
            if {b["id"] for b in online["bars"]}!=ids:limit(4,"外部记录小节覆盖不全")
            compare("FW",f,online,partial=mode=="partial")
    elif w["file"]:issue(4,"不能把其他编配、录音或离线材料作为网上同版谱")
    unresolved(4,("FW",))
    label={"same":"同版同声部","partial":"同版局部","other":"其他资料","offline":"按要求离线",
           "unavailable":"未取得可比来源","unverified":"未核验"}[mode]
    layer(4," · ".join(filter(None,(label,w["scope"],w["url"]))))
    gb=r["gb"];final=r["final"]
    if not standard_ok():issue(5,"国标原件缺失或摘要不符")
    if gb["pages"]!=pages or not filled(gb["note"]):issue(5,"请逐页对照国标，登记页号及实际复核条款")
    layer(5,f"已登记页 {gb['pages'] or '无'} / 共 {len(pages)} 页 · {gb['note'] or '待对照适用条款目检'}")
    if final["pages"]!=pages or not filled(final["note"]):issue(6,"未登记每页成品目检及回读结果")
    back=load("R",final["readback"])
    if not back:issue(6,"未从实际成品回读")
    compare("FR",f,back)
    unresolved(6,("FR",))
    audio=[]
    if build["audio"]:
        for ext,name in (("wav","audio-check.json"),("mp3","mp3-check.json")):
            if "practice."+ext not in hashes: continue
            if name not in hashes:issue(6,ext+" 缺少成品检测");continue
            check=read(dst/name)
            qc=check["counts"]
            audio.append(f"{ext.upper()} 检测失败 {qc['failed']} 项，存疑 {qc['uncertain']} 项")
            if not check["complete"] or check['issues'] or qc["clicks"]!=len(clicks) or qc["notes"]+qc["rests"]!=len(events):
                issue(6,"请查看 "+name+" 的 issues，逐项定位并复查")
        if not filled(final["listened"]):issue(6,"缺少实际试听记录")
        else:audio.append(final["listened"])
    else:limit(6,"未制音频，未试听 · "+(final["no_audio_reason"] or "原因待记录"))
    layer(6,f"已登记页 {final['pages'] or '无'} / 共 {len(pages)} 页 · {final['note'] or '待逐页复查'} · "+"。".join(audio))
    require(isinstance(r["questions"],list) and all(filled(s) for s in r["questions"]),"疑点请逐条写明页码、小节、拍位和问题")
    problems.extend(r["questions"])
    status="待确认" if problems else "核验有限" if limits else "六层已核对"
    return dict(version="3.0",title=f["title"],part=f["part"],status=status,layers=layers,
                problems=problems,limits=limits,comparisons=comparisons,changes=changes,focus=flags(f),
                comparison_files=read(dst/"comparison-files.json") if "comparison-files.json" in hashes else None,
                evidence_sha256=evidence,review_sha256=digest(dst/'review.json'),build_sha256=digest(dst/'build.json'))

def clean(item):
    return str(item).replace("|","／").replace("\n"," ").replace("\r"," ")

def brief(x):
    if not isinstance(x,dict):return clean(x)
    if 'p' not in x:return clean(json.dumps(x,ensure_ascii=False))
    extra=" ".join(f"{k}={v}" for k,v in x.items() if k not in ("p","midi","d","num","oct","offset","duration"))
    return clean(f"{x['p']} · {x['d']} · 起 {x['offset']} 长 {x['duration']} {extra}")

def markdown(d):
    lines=[f"# {clean(d['title'])} · {clean(d['part'])} · {d['status']}","",
        "已核对仅表示下列范围有记录。读谱者、目检、网络来源和试听由复核者登记。程序无法证明读谱者相互独立，也无法保证原谱识别无误。","",
        "| 层次 | 结果 | 检查范围与依据 |","|---|---|---|"]
    for s in d["layers"]:
        lines.append(f"| {s['layer']} {s['name']} | {s['status']} | {clean(s['detail'])} |")
    for heading,key in (("待确认事项","problems"),("未覆盖范围","limits")):
        if d[key]:
            lines+=["", "## "+heading, ""]+["- "+clean(t) for t in d[key]]
    side=d.get("comparison_files")
    if side:
        lines+=["","## 额外文件比较","",
                f"左侧为 {clean(side['first'])}，右侧为 {clean(side['other'])}，共 {side['groups']} 组差异。详见 differences.json。此比较不自动指定下方的独立读谱或参考角色。"]
    lines+=["","## 版本比对","","按原小节和小节内序号比对。起点从 0 算起，时长单位为四分音符。",""]
    for code,name in NAMES.items():
        item=d["comparisons"].get(code)
        result=f"右侧小节 {item['bars']}，差异 {item['count']} 项" if item else "未比较"
        lines.append(f"- {code}　{name}　{result}")
    if d["changes"]:
        lines+=["","| 差异编号 | 小节 / 项 | 左侧 | 右侧 | 取舍和依据 |","|---|---|---|---|---|"]
        for row in d["changes"]:
            lines.append(f"| {row['id']} | {row['bar']} / {row['index'] or row['field']} | {brief(row['left'])} | {brief(row['right'])} | {clean(row.get('decision','待确认'))} |")
    lines+=["","## 国标目检重点小节",""]+[f"- {k}　{v}" for k,v in d["focus"].items()]
    lines+=["","目检清单仅用于定位，仍须核实每一页。完整事件和证据摘要见 audit.json。",""]
    return "\n".join(lines)

def run(dst):
    require((dst/'build.json').is_file(),"缺少生成清单，请指定 3.0 或 2.0 成品目录")
    try:
        d=evaluate(dst)
        msg=markdown(d)
    except (ValueError,KeyError,TypeError,IndexError,AttributeError,OSError,ZeroDivisionError) as ex:
        d={"status":"待确认","error":str(ex)}
        msg="# 待确认\n\n本次验收未完成，请勿沿用此前结论。\n\n"+clean(ex)+"\n"
    save(dst/"audit.json",d)
    (dst/"audit.md").write_text(msg,encoding="utf-8")
    print("六层校验 · "+d['status']+" · audit.md")
    if "error" in d:raise ValueError(d["error"])
    return d

if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("directory",type=Path,help="含 build.json 和 review.json 的成品目录")
    try:
        report=run(p.parse_args().directory)
    except (ValueError,OSError) as ex:
        sys.exit("ERROR: "+str(ex))
    sys.exit({"六层已核对":0,"待确认":2,"核验有限":3}[report["status"]])
