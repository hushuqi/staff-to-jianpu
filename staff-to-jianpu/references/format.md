# 单声部记录与生成工具 3.0

在当前项目创建输入和独立输出目录。脚本用 Python 3.9+。生成后按 [六层验收操作](review.md) 更新 review.json 并重跑验收。仅校验输入的 --check-only 不生成验收报告。从本文件上一级找到 Skill 根目录，将下面的路径替换成实际路径。可直接调用 Codex 自带的 Python 运行环境。Windows 也可用 py -3。输入输出用 UTF-8。

```sh
python3 "<Skill目录>/scripts/jianpu.py" "first.json" -o "review/first" --check-only
python3 "<Skill目录>/scripts/jianpu.py" "first.json" -o "review/diff" --compare "reference.json" --check-only
python3 "<Skill目录>/scripts/jianpu.py" "edited.json" -o "review/final" --source "part.pdf"
python3 "<Skill目录>/scripts/jianpu.py" "改回的曲子.jianpu.json" -o "review/revised" --compare "edited.json"
```

- `--check-only` 只校验和导出记录。仅需简谱则用 `--no-audio`。目标目录必须不存在或为空。不同版本各选一个新目录。
- `--compare` 双方须先对齐小节号，比较两份独立录入的 JSON。差异输出按小节分组，含实际时值与偏移，注意等音、分拆延音、同音异谱也会列出。仅能证明两份记录之间的关系。
- `--self-test` 单独运行用于安装测试，会读取标准测试数据 `assets/demo.json`。若正在独立转写《晨练八小节》，先保存独立首稿，再运行自检或查看该数据。
- 纯标准库输出 SVG 内嵌的 A4 HTML、跟拍 WAV 和 JSON。可用 ReportLab 时一并生成 PDF。若有缺字可传 `--font "中文字体.ttf"` 指向本机 TrueType 字体，或将 HTML 打印成 PDF。能调用 FFmpeg 并支持 libmp3lame 时额外输出 MP3，解码后核查。没有这些可选工具时先用现有能力完成可用格式。

## 离线工程

- 完整生成自动创建可编辑的 editor.html 和 project.jianpu.json，另有静态 score.html。--source 为可选附件，支持 PDF、PNG、JPEG 和 WebP。无附件时可在工坊添加原谱。网页的“导出 / 分享”可单独下载含原谱、历史、标记和复核记录的 HTML，或工程 JSON。选“简谱 PDF”直接下载当前 A4 简谱。原谱逐行对齐时，还能选“五线谱 + 简谱 PDF”。两种下载均在本机完成，保留署名和页码，不调用浏览器打印对话框。当前有红号也可以导出。勿把浏览器的“网页另存为”当作曲库备份。
- 普通输入沿用 2.0 格式。工程格式标识为 jianpu-3，state.score 为当前输入，initial 是最初导入稿，versions 是命名版本列表，source 是原谱附件。state.flags 以从零开始的“小节数组索引:音符索引”为键。恢复版本前先自动留档。state.links 的页面编号从 1 起，位置与定位框为 0–1 的页面坐标，校订时可填入已核实的逐小节位置。保存位置时用小节数组索引，不直接用谱面编号。state.mapping 保存插删后的原位置，如缺少对应初稿则设为空值。cursor 记录上次选中的位置。
- initialLinks 按最初导入稿的小节索引保存附件坐标，恢复初稿时使用。不同原件的坐标和复核信息不能混用。更换附件后，清空当前的 state.links、state.review 和 initialLinks，已有版本标为 priorSource=true。恢复带此标记的历史版本时保留音乐内容和疑问，重新定位、复核。
- 直接传完整单曲工程，--compare 也接受单曲工程。原谱、标记、初始稿和版本会保留。工程里的疑问自动进入正式报告。网页独立记录的校对依据须据实复查后填写 review.json。网页与正式脚本的排版可能不同，每一份最终用于排练的 PDF 都须目检。最初的独立稿 A、B 及其差异另存，不可以导入稿替换。
- 整库格式为 jianpu-library-3。读取 projects 数组，按用户要求逐曲另存为单曲工程，不要默选同名曲。回传有改动时导入为副本、比较差异。不要上传私有资料。

## 输入

最小例子为两小节实音双簧管。写的是演奏者在五线谱上读到的含调号、临时变音的**完整记谱音名**。

```json
{
  "title": "小练习", "part": "双簧管一",
  "transpose": 0, "anchor": "C4", "label": "C", "signature": 0,
  "meter": "4/4", "beat": "q", "bpm": 72,
  "bars": [
    {"id": 1, "notes": [{"p":"C5","d":"q","dyn":"mf","slur":2}, "D5:q", "E5:h"]},
    {"notes": "G4:e A4:e B4:q C5:h"}
  ]
}
```

- 只使用上述字段和下列可选字段。曲级 `credit` 是署名。音名采用科学音高，中央 C 是 C4，变音用 ASCII 的 b、bb、#、##。每个音都明确填最终记谱音高，包括调号音、同小节后续音和跨线延音。自然音直接写 B4。R 表示休止。
- `transpose` 是实音减记谱音的半音数。移调记谱的降 B 单簧管用 -2。若该谱已用实音则填 0。`anchor` 为中音 1 的记谱音名，`label` 为 1 的实音音名（不含八度）。降 B 调单簧管固定记法用 C4 与 Bb。写作 F 大调的该乐器如改首调可用 F4 与 Eb。`signature` 是原五线谱调号的升号数量，降号记负数，一降填 -1，无升降填 0。不能再按调号给已写实的音名重复移调。
- `meter` 如 2/2、3/4、6/8。`beat` 是速度及点击单位，二分音符 h、四分音符 q、附点四分音符 q.。`bpm` 是每分钟该单位的次数。三者和 anchor、label、signature 都可由小节覆盖，从该小节起沿用。换拍时核实节拍单位。
- `id` 取整数，默认从 1 连续递增，弱起可用 0。每小节有 `notes` 或 `"rest":true`。多小节休止逐小节记录，工具逐节按拍量写普通休止符。弱起、末尾补足等不完全小节用 `"actual":"1/2"` 等标**四分音符个数**，须有原谱依据。不能用它消除缺拍报错。可选 `mark` 排练号、`text` 短提示、`break_before` 强制另起一行。
- 反复起止用 `repeat_start`、`repeat_end` 布尔值。房子起始写 `"ending":"1."` 等。全曲 `"play":[1,2,3,1,2,4]` 明确每次实际经过的小节。逐次验证跳转，脚本不替你决定走法。多小节房子、D.S.、Coda 等须补充谱面标注。
- `notes` 可为以空格分开的字符串，或由简写字符串和对象组成的数组。简写为 `C#5:e.`，完整写法为 `{"p":"C#5","d":"e."}`。w h q e s t x 依次为全、二分、四分、八分、十六分、三十二分、六十四分。点号表示附点，可用 q.. 等。g 为不占拍的前倚音，试听从紧随其后的主音借时。长时值优先按谱拆记并用 tie。每组连音首音写 `"tuplet":[3,2]` 表示从这里起连续三个音按两个同种音的时长演奏，d 仍填谱面原时值，限同小节。
- `"tie":true` 从本音延至下一同高音，不重新起音。连奏首音写 `"slur":4` 覆盖含本音的连续四音，允许跨行、跨小节。辅助颤音如 `"tr":"A5"` 要给出记谱辅助音，结合调号及临时记号判定。小节内部变音、跨行延音重标、延音后变音、同小节跨八度提示会自动处理。对上一小节结束时仍有效的临时变音，下一小节原调号该级未变时各八度首次回到本位音加提示，‘靠近’未量化，需结合谱面复查，提示性升降可用 `"acc":true`。可选 `dyn`（ppp 到 fff、sf、sfz），`accent`、`staccato`、`tenuto` 为布尔值。小节属性 `"double":true` 在该小节之前画双小节线。
- 小节的 `text` 可写 Solo 等段落提示。音符的 `text` 是显示在该音上方的短字符串，例如 `"text":"rit."`。谱面文字不自动改变速度或力度。
- 在渐强起点填 `"wedge":"crescendo"`，渐弱用 `"wedge":"diminuendo"`。可同时填 `"wedgeSpan":3` 表示从此项起画到第三项结束。省略跨度时只覆盖本项。单独写 `wedgeSpan` 无效。
- 在颤音起点填 `"trillSpan":2` 表示画 tr 及覆盖两项的波线。单独标注波线不会补入辅助音或改变音频。若同一项同时填入 `tr`，谱面只显示一次 tr，音频沿用原有辅助音规则。波线不自动把辅助音应用于后续各音。
- 两类跨度均为含起始项的正整数，按书面顺序计算，可跨小节、跨行及跨页。每个休止项也计数一次，`rest:true` 的整小节计一项。跨度不能超过曲末。长音排成多个时值横线仍只算一项。脚本在静态 HTML 与 PDF 中画出这些表情记号，将涉及的小节列入目检范围。渐强渐弱仅供读谱，不调整合成音量。若同类线条重叠或标记密集，须目检排版。
- 例如 `{"p":"G4","d":"h","text":"rit.","trillSpan":2,"wedge":"diminuendo","wedgeSpan":2}` 后接 `"G4:h"`，表示从第一个二分音符起提示渐慢，颤音波线和渐弱线都覆盖两个二分音符。
- 复杂多声部先分流。嵌套连音、交错延音、不规则混合拍、超密集小节、非整数小节号等超出模板时，请在工作区另做针对性处理，保留原谱符号和编号。

## 输出和核查

- `input.json` 原始输入副本。`ledger.json` 含 num、oct、sign、midi 和小节内 offset、duration（以四分音符为 1 的分数）。midi 是**合奏实音**。数字 0 为休止。每一次独立校对都须回看谱面。
- `timeline.json` 记录展开反复及合并延音后的事件、节拍和时长。时间以秒计。`differences.json` 只在传入另一份记录时生成。通过 bar、index（小节内从 1 起）定位。
- `score.pdf`、`score.html`，`practice.wav`、`practice.mp3` 按可用能力提供。文件名可在交付副本中改为曲名和声部。渲染并逐页检查，包括长标题、小节号、调号切换、临时变音有效范围、连线及页边距。
- `audio-check.json` 核查 WAV，`mp3-check.json` 核查解码后的 MP3。查看 counts 和 issues。用音频报告从 0 开始的 index 查 timeline 的 events 或 clicks，找到原小节。failed 需复查，uncertain 表示需额外验证。合成音用于音准、节拍练习，不代表真实演奏音色。节拍点击依据指定 beat，结尾附 0.2 秒余量。
