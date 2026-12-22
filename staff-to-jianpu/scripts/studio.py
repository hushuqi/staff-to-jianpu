"""Round-trip 3.0 projects and embed a private, offline copy in the editor."""
import base64
import json
import uuid
from pathlib import Path

TEMPLATE = Path(__file__).resolve().parents[1] / "assets" / "editor.html"
SEED = '<script id="seed" type="text/plain">'


def score_data(doc):
    """Read a 2.0 score or the current working copy in a 3.0 project."""
    if not isinstance(doc, dict) or doc.get("format") != "jianpu-3":
        return doc
    state = doc.get("state")
    if not isinstance(state, dict) or not isinstance(state.get("score"), dict):
        raise ValueError("3.0 工程缺少当前曲谱 state.score")
    return state["score"]


def questions(project):
    flags = project["state"].get("flags", {})
    if not isinstance(flags, dict):
        raise ValueError("3.0 工程疑问列表格式错误")
    bars = project["state"]["score"]["bars"]
    first = bars[0].get("id", 1)
    result = []
    for key, message in flags.items():
        try:
            b, i = map(int, key.split(":"))
            if b < 0 or i < 0 or b >= len(bars):
                raise ValueError
            label = f"第 {bars[b].get('id', first+b)} 小节第 {i+1} 项"
        except (TypeError, ValueError, AttributeError):
            label = f"工程标记 {key}"
        text = message.strip() if isinstance(message, str) and message.strip() else "尚未解决"
        result.append(text if text.startswith(label) else label+" · "+text)
    return result


def source_data(name, content):
    # Accept only formats that the offline editor can display. Never embed a path.
    if b"%PDF-" in content[:1024]:
        mime = "application/pdf"
    elif content.startswith(b"\x89PNG\r\n\x1a\n"):
        mime = "image/png"
    elif content.startswith(b"\xff\xd8\xff"):
        mime = "image/jpeg"
    elif content.startswith(b"RIFF") and content[8:12] == b"WEBP":
        mime = "image/webp"
    else:
        raise ValueError("原谱需为 PDF、PNG、JPEG 或 WebP 文件")
    return dict(name=str(name).replace("\\", "/").split("/")[-1], mime=mime,
                data=base64.b64encode(content).decode("ascii"))


def prepare(doc, source=None):
    score = score_data(doc)
    old = doc if doc is not score else {}
    state = dict(flags={}, review={}, links={}, score=score)
    state.update(old.get("state", {}))
    attachment = old.get("source")
    versions = old.get("versions", [])
    replaced = False
    if source is not None:
        attachment = source_data(source.name, source.read_bytes())
        replaced = bool(old) and (old.get("source") or {}).get("data") != attachment["data"]
        if replaced:
            state.update(links={}, review={})
            versions = [dict(v, priorSource=True) for v in versions]
    elif attachment is not None:
        attachment = source_data(attachment["name"], base64.b64decode(attachment["data"], validate=True))
    metadata = {}
    if old.get("conversion") in ("staff-to-jianpu", "jianpu-to-staff", "staff-only", "manual", "unknown"):
        metadata["conversion"] = old["conversion"]
    elif not old and source is not None:
        metadata["conversion"] = "staff-to-jianpu"
    if old.get("generatedStaff") is True:
        metadata["generatedStaff"] = True
    if isinstance(old.get("numberReference"), bool):
        metadata["numberReference"] = old["numberReference"]
    if attachment and not replaced and old.get("numericSource") is True:
        metadata["numericSource"] = True
    if not replaced and "initialLinks" in old:
        metadata["initialLinks"] = old["initialLinks"]
    return dict(format="jianpu-3", name=score["title"], state=state, **metadata,
                **({"cursor": old["cursor"]} if "cursor" in old else {}),
                initial=old.get("initial", score), versions=versions,
                source=attachment, origin=old.get("origin", "Skill 转写"))


def render(project):
    # Only the first occurrence is the data node. Client-side export also
    # contains the literal marker, which must remain unchanged.
    before, start, tail = TEMPLATE.read_text(encoding="utf-8").partition(SEED)
    _, end, after = tail.partition("</script>")
    if not start or not end:
        raise ValueError("离线编辑器模板缺少 seed 数据区")
    obj = dict(token=str(uuid.uuid4()), open=True, projects=[project])
    raw = json.dumps(obj, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    return before + start + base64.b64encode(raw.encode("utf-8")).decode("ascii") + end + after
