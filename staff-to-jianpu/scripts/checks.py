"""Offline regression samples for --self-test. No live web review, audio listening or other agent is simulated as real work."""
from copy import deepcopy
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch
import base64
import json
import engrave
import review
import studio
from jianpu import convert, differences, plan, read, require, save

def regression():
    for rel in ("references/review.md","references/gb-checklist.md","scripts/practice.py"):
        require((review.ROOT/rel).is_file(), "缺少 "+rel)
    require(review.standard_ok(),"国标文件与 3.0 随附原件不一致")
    sample=read(review.ROOT/"assets/demo.json")
    correct=convert(sample)
    require(review.backcheck(correct)==27,"八小节反算错误")
    labeled=deepcopy(correct)
    labeled["bars"][0]["mark"]=1
    text_label=deepcopy(labeled)
    text_label["bars"][0]["mark"]="1"
    require(not differences(labeled,text_label) and not review.diff(labeled,text_label,"AB"),"排练号类型导致误报")
    require(differences(correct,text_label) and review.diff(correct,text_label,"AB"),"未发现排练号变化")
    require(review.flags(correct)["6.3.9 / 7.10 延音及连奏"]=="2、7–8","连线目检范围漏记")
    compound=convert({**sample,"bars":[{"meter":"6/8","beat":"q.","notes":"G4:h."}]})
    require(engrave.slots(compound["bars"][0]["notes"][0],"6/8")==[(5,0,1)]*2 and
            len(plan(compound)[0])==1,"6.3.13 复拍长音分组错误")
    err=deepcopy(sample)
    err["bars"][0]["notes"][1]="A4:q"
    wrong=convert(err)
    require(plan(wrong)[1:]==plan(correct)[1:],"错音测试拍数异常")
    delta=review.diff(correct,wrong,"AB")
    require(len(delta)==1 and delta[0]["bar"]==1 and delta[0]["index"]==2 and
            (delta[0]["left"]["num"],delta[0]["right"]["num"])==(5,6),"等时错音未定位")
    rhythm=deepcopy(sample)
    rhythm["bars"][0]["notes"][1:3]=["G4:e","A4:q."]
    require(len(review.diff(correct,convert(rhythm),"AB"))==2,"等拍节奏错误未发现")
    score={**sample,"signature":0,"bars":[
        {"notes":["F#4:q","F5:q","F#4:q",{"p":"F#4","d":"q","tie":True}]},
        {"notes":"F#4:q E4:q F#4:q G4:q"},
        {"rest":True},
        {"meter":"2/4","break_before":True,"notes":"C4:h"}]}
    for newline in (True,False):
        score["bars"][1]["break_before"]=newline
        s=convert(score)
        require(review.backcheck(s)==10,"延音反算错误")
        marks=[[item.get("sign","") for item in b["notes"]] for b in s["bars"]]
        require(marks[:2]==[["#","n","",""],["","","#",""]],"6.2.5 变音或辅助提示错误")
        with patch.object(engrave,"sign",wraps=engrave.sign) as signs, patch.object(engrave,"show_meter",wraps=engrave.show_meter) as meters:
            page=engrave.layout(s)[0]
            require([v.args[2] for v in signs.call_args_list].count("#")==2+int(newline),"6.2.5 跨行重标错误")
            xy=sorted((v.args[1],v.args[0],v.args[2]) for v in meters.call_args_list)
            require([v[2] for v in xy]==["4/4","2/4","2/4"] and xy[1][1]>500 and xy[2][1]<60 and xy[2][0]>xy[1][0],"6.3.11 行末提示拍号错误")
        require(sum(t[0]=="text" and t[3]=="0" and t[4]==18 for t in page)==4,"6.3.7 整小节休止错误")
    trip=convert({**sample,"bars":[{"notes":[{"p":"F4","d":"e","tuplet":[3,2]},"G4:e","A4:e","Bb4:h."]}]})
    require(review.backcheck(trip)==4,"连音组反算错误")
    plain={**sample,"bars":[{"notes":[{"p":"F4","d":"w"}]},
                           {"break_before":True,"notes":[{"p":"F4","d":"h","tr":"G4"},"R:h"]}]}
    expr=deepcopy(plain)
    expr["bars"][0]["notes"][0].update(trillSpan=2,wedge="crescendo",wedgeSpan=3,text="rit.")
    expr["bars"][1]["double"]=True
    scored=convert(expr)
    require(plan(scored)==plan(convert(plain)),"仅增加表情标记时音频不应改变")
    require(review.flags(scored)["渐强、渐弱及续接"]=="1–2","跨小节渐强未纳入复核")
    require(studio.score_data(studio.prepare(expr))==expr,"工程回传丢失表情标记")
    expr["bars"][1]["notes"][0]["trillSpan"]=1
    page=engrave.layout(convert(expr))[0]
    require(sum(t[0]=="text" and t[3]=="tr" for t in page)==2,"颤音标记丢失或重复")
    expr["bars"][0]["notes"][0]["wedgeSpan"]=4
    try:convert(expr)
    except ValueError as exc:require("wedgeSpan" in str(exc),"表情错误定位异常")
    else:raise ValueError("未发现越过曲末的渐强线")
    with TemporaryDirectory() as tmp:
        d=Path(tmp)
        p=studio.prepare(sample)
        require(studio.score_data(p)==sample and not p["source"] and not studio.questions(p),"工程起始状态错误")
        source=d/"原谱.pdf"
        source.write_bytes(b"%PDF-1.4\n%%EOF")
        p["state"]["flags"]={"0:1":"核对音高"}
        p["state"]["score"]={**sample,"title":"测试 </script> 中文曲名"}
        project=studio.prepare(p,source)
        source.unlink()
        require(studio.prepare(project)==project and project["initial"]==sample and
                project["source"]["name"]=="原谱.pdf","工程回读丢失初稿、原谱或修订")
        with_links=deepcopy(project)
        with_links["initialLinks"]={"0":{"page":1,"y":0.35}}
        with_links["state"].update(links=with_links["initialLinks"],review={"read":"第 1 页"})
        with_links["versions"]=[dict(label="排练稿",state=deepcopy(with_links["state"]))]
        source.write_bytes(base64.b64decode(project["source"]["data"]))
        require(studio.prepare(with_links,source)==with_links,"相同附件的定位和复核信息丢失")
        source.write_bytes(b"%PDF-1.4\n% changed\n%%EOF")
        replaced=studio.prepare(with_links,source)
        require("initialLinks" not in replaced and not replaced["state"]["links"] and
                not replaced["state"]["review"] and replaced["versions"][0].get("priorSource") and
                "priorSource" not in with_links["versions"][0] and with_links["state"]["review"],
                "更换附件时应隔离旧定位和复核记录，并保留旧版原始信息")
        html=studio.render(project)
        raw=html.partition(studio.SEED)[2].partition("</script>")[0]
        seed=json.loads(base64.b64decode(raw,validate=True))
        require(seed["projects"]==[project] and seed["open"] and seed["token"] and
                project["name"] not in html,"离线编辑器内联工程错误")
        events,ticks,secs=plan(correct)
        save(d/'input.json',sample)
        save(d/'ledger.json',correct)
        save(d/'timeline.json',dict(events=events,clicks=ticks,length=secs))
        (d/'score.html').write_text(engrave.svg(engrave.layout(correct)[0]),encoding="utf-8")
        with patch("builtins.print"):
            first=review.start(d,1,False,studio.questions(project))
        require(len(first['layers'])==6 and first["status"]=="待确认","缺少复核证据时不应通过")
        questions=["第 1 小节第 2 项 · 核对音高"]
        require(read(d/"review.json")["questions"]==questions and questions[0] in first["problems"],"疑问未进入复核报告")
        r=review.template()
        save(d/"a.json",studio.prepare(sample))
        save(d/"b.json",err)
        r["first"]["file"]="a.json"
        r["second"]["file"]="b.json"
        save(d/"review.json",r)
        result=review.evaluate(d)
        require(result["comparisons"]["AB"]["count"]==1 and result["layers"][1]["status"]=="待确认","双稿冲突未拦截")
        (d/'score.html').write_text("changed",encoding="utf-8")
        try:review.evaluate(d)
        except ValueError as exc: require("score.html" in str(exc),"摘要检查异常")
        else:raise ValueError("未检测到已改变的成品")

if __name__=="__main__":
    regression()
    print("PASS staff-to-jianpu 3.0 regression")
