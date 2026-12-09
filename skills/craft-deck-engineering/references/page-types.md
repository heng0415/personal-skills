# 页型与字段

每页是 `pages` 数组里的一个对象。通用字段：

| 字段 | 说明 |
| --- | --- |
| `type` | 页型，见下表 |
| `label` | 眉题（小字，强调色），如「功能一 · 问答」 |
| `title` | 标题：一句对读者说的话，单色、一行 |
| `lead` | 导语（可选），一两句 |
| `nav` | 页脚导航高亮哪一章（对应 `meta.nav` 的 `key`） |
| `notes` | 讲者备注 ＝ 讲稿（做配套视频时就是旁白） |
| `sid` | 配套视频里对应的幕 id |
| `band` | 页底一条结论或提示 `{ label, text }`（部分页型支持，每页至多一条） |

## 页型

**加粗**的是必填；其余可选。写了表里没有的字段、或漏了必填字段，构建会直接报「第几页、哪个字段」。

| type | 用来讲什么 | 专有字段 |
| --- | --- | --- |
| `cover` | 封面 | **`title: [行…]`** `label` `sub` `date` `image`（或 `points: [要点…]`，两者都不给右侧面板是空的） |
| `toc` | 目录（竖列，一行一部分） | **`items: [{ t, d }]`** |
| `chapter` | 章节页：给节奏 | **`n`** **`title`** `lead` `points: [短名…]` |
| `story` | 场景开场：一个人、一个时间点、几件事 | **`title`** **`items: [{ time, t, d }]`** `image` `window` `marks` |
| `problems` | 卡点：三到四个难处 | **`title`** **`items: [{ t, d }]`** `band` |
| `feature` | 功能页：截图 ＋ 场景 · 怎么做 · 带来什么 | **`title`** **`image`** `window` `scene` `how: [条…]` `value` `marks` |
| `figure` | 整幅图：架构图、流程图 | **`title`** **`image`** `caption` `band` `marks` |
| `cards` | 并列的几件事 | **`title`** **`items: [{ cap, t, d }]`** `perRow` `band` |
| `steps` | 步骤、落地路径（横向 3–6 步） | **`title`** **`items: [{ t, d }]`** `band` |
| `table` | 对比、清单、分工 | **`title`** **`head: [..]`** **`rows: [[..]]`** `widths: [比例…]` `size` |
| `facts` | 至多四个硬数字 | **`title`** **`items: [{ big, cap, note }]`** `band` |
| `logos` | 客户墙：按行业分列 | **`title`** **`cols: [{ industry, items: [{ name, logo }] }]`** |
| `end` | 结尾留资 | **`title: [行…]`** `cta` `mail` `qr` |

几点行为：

- `band` 只有 `problems` `figure` `cards` `steps` `facts` 支持；表格页要结论就写进导语 `lead`。
- `story` 建议配一张图（界面或现场）。不给图时时间线会整体放大并靠左排，右边留白；同一张截图不要在三页里反复出现，封面可以改用 `points`。
- 内容少的页（`problems` `cards` `steps` `table` `toc`、无图的 `story`）会自动放大到占满大约八成高度；想更满就加内容，而不是加字号。
- `end` 没有二维码时只排文字；没有邮箱时不显示邮箱。

## 截图标注（marks）

`feature`、`figure`、`story` 的图片如果有同名 `xxx.marks.json`，引擎自动在图上画编号框：

```json
[{ "n": 1, "x": 0.17, "y": 0.07, "w": 0.82, "h": 0.12 }]
```

坐标是 0–1 的相对位置。用技能 `craft-prototype-shots` 的截图脚本按页面元素量出，不要手估。
`feature` 页的标注数量要与 `how` 的条数相同（引擎会检查）：编号 1 的框对应第 1 条「怎么做」。
不想画框：页面里写 `marks: false`。

## 选页型的原则

- 一页一件事。一页想讲两件事就拆成两页。
- 先问「这页的内容是什么关系」：先后 → `steps`；并列 → `cards`；对照 → `table`；一个界面 → `feature`；一张图 → `figure`。
- 不要连续四五页都是 `cards`。卡片是最容易做也最容易显得敷衍的版式。
- 数字页（`facts`）每个数字都要能回答「出处是什么」。答不出就不放。
- 章节页（`chapter`）在 15 页以上的 deck 里才需要，短 deck 用页脚导航就够。
