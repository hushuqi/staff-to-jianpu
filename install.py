"""Local installer for staff-to-jianpu. Python 3.9+. No downloads, package installs or network access."""
import argparse
import datetime
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

NAME="staff-to-jianpu"
HERE=Path(__file__).resolve().parent
SOURCE=HERE/NAME

def check_files(directory):
    manifest=json.loads((HERE/"files.json").read_text(encoding="utf-8"))
    required={"SKILL.md","agents/openai.yaml","assets/demo.json","references/format.md",
              "references/review.md","references/gb-checklist.md","references/GBT-46845-2025.pdf",
              "assets/editor.html","scripts/studio.py","scripts/jianpu.py","scripts/engrave.py","scripts/checks.py","scripts/practice.py","scripts/review.py"}
    if set(manifest)!=required:raise ValueError("3.0 文件清单不完整，请重新解压 ZIP。")
    for rel,expected in manifest.items():
        file=directory/rel
        if file.is_symlink() or not file.is_file() or directory.resolve() not in file.resolve().parents:
            raise ValueError("缺少或无法核对 "+rel)
        if hashlib.sha256(file.read_bytes()).hexdigest()!=expected:
            raise ValueError("内容与清单不符 "+rel)
    return sorted(required)

def self_test(root):
    subprocess.run([sys.executable,"-B","-S",str(root/"scripts/jianpu.py"),"--self-test"],check=True)

def main():
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--upgrade",action="store_true",help="备份已有同名技能后安装")
    cli.add_argument("--check",action="store_true",help="只检查解压包和离线自检")
    args=cli.parse_args()
    if sys.version_info<(3,9):raise ValueError("需要 Python 3.9 或更高版本。")
    files=check_files(SOURCE)
    if args.check:
        self_test(SOURCE)
        print("3.0 安装文件完整，未安装。")
        return
    home=Path.home()
    candidates=[home/".agents"/"skills"/NAME, home/".codex"/"skills"/NAME]
    if os.environ.get("CODEX_HOME"):
        candidates.append(Path(os.environ["CODEX_HOME"]).expanduser()/"skills"/NAME)
    existing=[]
    for p in candidates:
        if p.is_symlink():raise ValueError("检测到同名符号链接，请手动核对 "+str(p))
        if p.exists() and p.resolve() not in [e.resolve() for e in existing]:existing.append(p)
    if len(existing)>1:raise ValueError("发现多个同名技能，保留一份后再升级。位置为 "+str(existing))
    dst=existing[0] if existing else candidates[0]
    if existing:
        if not (dst/"SKILL.md").is_file() or not dst.is_dir():
            raise ValueError("同名位置不是可升级的技能，未更改 "+str(dst))
        if dst.resolve()==SOURCE or dst.resolve() in SOURCE.parents:
            raise ValueError("请从技能目录以外的解压文件夹运行。")
        if not args.upgrade:raise ValueError("已有同名技能，未更改。升级时请加 --upgrade。")
    dst.parent.mkdir(parents=True,exist_ok=True)
    backup=None
    with tempfile.TemporaryDirectory(prefix=".jianpu-",dir=dst.parent) as folder:
        stage=Path(folder)/NAME
        for rel in files:
            (stage/rel).parent.mkdir(parents=True,exist_ok=True)
            shutil.copyfile(SOURCE/rel,stage/rel)
        check_files(stage)
        self_test(stage)
        if existing:
            backup=dst.parent.parent/"skill-backups"/(NAME+"-"+datetime.datetime.now().strftime("%Y%m%d-%H%M%S-%f"))
            backup.parent.mkdir(parents=True,exist_ok=True)
            if backup.exists():raise ValueError("备份位置已存在，停止更新。")
            dst.rename(backup)
            print("旧版已备份至",backup)
        try:
            if dst.exists() or dst.is_symlink():raise ValueError("安装位置发生变化，已停止。")
            stage.rename(dst)
            check_files(dst)
        except Exception:
            if not stage.exists() and dst.is_dir():dst.rename(stage)
            if backup and not dst.exists():backup.rename(dst)
            raise
    print("已安装 staff-to-jianpu 3.0",dst)
    print("请在 Codex 新会话中输入 $staff-to-jianpu。若尚未刷新，请重启应用。")

if __name__=="__main__":
    try:main()
    except (ValueError,OSError,subprocess.CalledProcessError) as exc:sys.exit("ERROR: "+str(exc))
