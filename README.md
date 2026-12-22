# 简谱工坊 3.0

为乐队排练准备的离线工具。把五线谱转成简谱，也能从简谱生成五线谱。原谱和改稿上下对照，点一个音就能试听对应位置。

**[下载 3.0 安装包](https://github.com/hushuqi/staff-to-jianpu/releases/latest) · [五页操作图解](./00-先看这里-安装与使用图解.pdf) · [快速入门](./START-HERE.txt)**

![《合奏练习》同步试听。黄色标出正在播放的音，紫框标出改动。](./preview.png)

## 第一次使用

1. 下载发布页里的 `staff-to-jianpu-3.0.zip` 并解压。也可以在仓库首页选择 **Code → Download ZIP** 下载整个项目。
2. 用 Chrome 或 Edge 打开解压目录里的 **简谱工坊.html**。只用网页版无需安装 Python、Codex 或其他软件。
3. 点 **试用练习谱**。选《晨练八小节》练习五线谱转简谱，或选《合奏练习》练习简谱转五线谱。
4. 点可编辑行的一个音，按数字键修改，再点 **从这里播放**。确认后选择 **导出 / 分享**，直接下载排练 PDF。

详细操作、快捷键和安装说明请打开解压目录中的 **使用说明.html**。

## 带到排练现场

| 想做什么 | 操作 |
| --- | --- |
| 对照原谱改音 | 一行五线谱、一行简谱。修改可编辑行，原稿保留。紫框标出改动，排练 PDF 隐藏编辑标记。 |
| 反复听难点 | 点音符听单音，用“听本小节”或“从这里播放”连听。可调速、设循环和打开节拍。 |
| 核对拍数 | 点红色小节号看原因，切换上一处、下一处，或忽略当前提示。保留提示也可导出。 |
| 保存多个版本 | 点击曲名设置名称和署名，选“保存版本”留档。在“更多 → 历史版本”找回之前的谱。 |
| 发给队友 | 演奏用 PDF、MP3 或 WAV。要接着改就发单曲工程或可编辑网页。对方改完后需重新导出发回。 |
| 换电脑 | 先点“备份曲库”。在新电脑上打开工坊，点“恢复备份”。 |

**识谱范围**　适合单声部排练分谱。优先导入 MusicXML 或 MXL。PDF 与图片识谱会生成待校对草稿，请按原件核对移调、八度、节奏、表情和反复。自动检查无法保证每个音都正确。

**数据保存**　曲库保存在当前浏览器中。离开前确认显示“已自动保存”。清理浏览器数据、换设备或移动网页前请备份。单曲工程和分享网页可能含原谱、历史版本及复核记录，发送前请检查内容。

## 可选的 Codex 技能

使用 Python 3.9 或更高版本，在解压目录中运行下面的命令。只想检查文件时，运行第一行即可。安装会先备份同名旧版。

```sh
python3 install.py --check
python3 install.py --upgrade
```

Windows 可将 `python3` 换成 `py -3`。安装后在 Codex 新会话中输入 `$staff-to-jianpu`。参见[技能说明](./staff-to-jianpu/SKILL.md)、[六层校验](./staff-to-jianpu/references/review.md)和[国标核对清单](./staff-to-jianpu/references/gb-checklist.md)。

## 开发和测试

网页源码在 [web](./web)，技能和制谱脚本在 [staff-to-jianpu](./staff-to-jianpu)。第三方组件的许可信息见 [LICENSES.txt](./web/vendor/LICENSES.txt)。单文件网页已经包含运行所需的资源。

在仓库根目录运行下列命令，重建离线网页、核对生成文件，再执行[回归测试](./tests/README.md)。测试需要 Node.js 20+ 和 Python 3.9+。

```sh
python3 tools/build.py
python3 tools/build.py --check
python3 install.py --check
node --test
```
