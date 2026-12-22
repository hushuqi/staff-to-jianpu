"""使用 Python 3.9+ 标准库离线构建分享版，或用 --check 只核对生成物。"""

import argparse
import base64
import hashlib
import json
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
SKILL = Path("staff-to-jianpu")
EDITOR = Path("assets/editor.html")

# Independent browser libraries load before the closure shared by editor modules.
LIBRARIES = (
    "vendor/abc.min.js", "vendor/music-lame.min.js",
    "music.js", "xml.js", "omr.js", "notation.js",
)
MODULES = (
    "core", "library", "files", "credits", "pairs", "edits", "editor",
    "expressions", "issues", "pdf", "audit", "number-text", "numeric-omr",
    "staffxml", "reference", "staff", "reverse", "actions",
)
RESOURCES = (
    ("pdfmain", "pdf.min.mjs"),
    ("pdfworker", "pdf.worker.min.mjs"),
    ("licenses", "LICENSES.txt"),
    ("lamesource", "music-lamejs.tgz"),
)
# These are the files installed by install.py. Do not sweep a working folder
# into a public build, since it may also contain users' scores or backups.
SKILL_INPUTS = (
    "SKILL.md", "agents/openai.yaml", "assets/demo.json",
    "references/format.md", "references/review.md", "references/gb-checklist.md",
    "references/GBT-46845-2025.pdf", "scripts/studio.py", "scripts/jianpu.py",
    "scripts/engrave.py", "scripts/checks.py", "scripts/practice.py",
    "scripts/review.py",
)


def encoded(data):
    return base64.b64encode(data).decode("ascii")


def compact_json(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"),
                      allow_nan=False).encode("utf-8")


def data_block(name, data):
    return f'<script id="{name}" type="text/plain">{encoded(data)}</script>\n'


def script_body(path):
    source = path.read_text(encoding="utf-8")
    if "</script" in source.lower():
        raise ValueError(f"{path.name} 中含有未转义的 script 结束标签")
    return source


def demo_project(root):
    score = json.loads((root / SKILL / "assets/demo.json").read_bytes())
    links = json.loads((root / "web/demo-links.json").read_bytes())
    if set(links) != {str(i) for i in range(len(score["bars"]))}:
        raise ValueError("练习谱小节数与原谱定位数据不一致")
    source = root / "demo-clarinet.pdf"
    return {
        "format": "jianpu-3", "conversion": "staff-to-jianpu",
        "name": score["title"],
        "state": {"score": score, "flags": {}, "review": {}, "links": links},
        "initial": score, "versions": [],
        "source": {"name": source.name, "mime": "application/pdf",
                   "data": encoded(source.read_bytes())},
        "origin": "内置练习谱 · 可试改及试听",
    }


def render(root):
    web = root / "web"
    template = (web / "page.html").read_text(encoding="utf-8")
    css = (web / "extra.css").read_text(encoding="utf-8")
    if template.count("</style>") != 1 or "</style" in css.lower():
        raise ValueError("请检查 page.html 中的 style 插入位置和 extra.css")
    parts = [
        template.replace("</style>", css + "\n</style>"),
        data_block("example", compact_json(demo_project(root))),
        data_block("numberExample", (root / "demo-jianpu.pdf").read_bytes()),
    ]
    for name, filename in RESOURCES:
        parts.append(data_block(name, (web / "vendor" / filename).read_bytes()))
    for filename in LIBRARIES:
        attr = ' id="lamejs-library"' if filename == "vendor/music-lame.min.js" else ""
        parts.append(f"<script{attr}>\n{script_body(web / filename)}\n</script>\n")

    # The share/export code replaces this exact node to embed one project.
    seed = {"projects": [], "token": "standard", "open": False}
    parts.append(data_block("seed", compact_json(seed)))
    body = "\n".join(script_body(web / (name + ".js")) for name in MODULES)
    parts.append("<script>\n(()=>{\n" + body + "\n})();\n</script></body></html>")
    return "".join(parts).encode("utf-8")


def outputs(root):
    page = render(root)
    files = {name: hashlib.sha256((root / SKILL / name).read_bytes()).hexdigest()
             for name in SKILL_INPUTS}
    files[EDITOR.as_posix()] = hashlib.sha256(page).hexdigest()
    manifest = json.dumps(files, sort_keys=True, indent=2) + "\n"
    return {
        Path("简谱工坊.html"): page,
        SKILL / EDITOR: page,
        Path("files.json"): manifest.encode("utf-8"),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="仅比较，不写文件")
    args = parser.parse_args()
    artifacts = outputs(ROOT)
    stale = []
    for relative, data in artifacts.items():
        path = ROOT / relative
        if path.is_file() and path.read_bytes() == data:
            continue
        if args.check:
            stale.append(relative.as_posix())
        else:
            path.write_bytes(data)
            print("已生成", relative)
    if stale:
        raise SystemExit("生成物缺失或与源码不一致，请重新构建\n" + "\n".join(stale))
    print("分享版网页、技能模板和安装清单一致。")


if __name__ == "__main__":
    main()
