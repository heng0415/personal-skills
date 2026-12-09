# 现成页型与字段

在 `script.js` 的一幕里写 `type` 和 `spec`。每一幕的通用字段：

| 字段 | 说明 |
| --- | --- |
| `id` | 幕 id（与配套 PPT 页的 `sid` 相同） |
| `station` | 属于顶部进度条的第几站（从 0 起）；封面与片尾写 `-1` |
| `kicker` `head` | 角标与标题（封面、片尾不写） |
| `beats` | 讲稿：每拍一两句 |
| `music` | 这一幕起用哪种配乐编制，不写沿用上一幕 |
| `lead` `tail` | 这一幕开头、结尾的留白秒数（可选） |

## 页型

| type | 用来讲什么 | spec |
| --- | --- | --- |
| `cover` | 封面，第一帧即完整 | `label` `title: [行…]` `sub` `image`（或 `points: [..]`）`note` |
| `keywords` | 理念、难处、价值：文字是主体 | `words: [{ t, size: 'xl'｜'l'｜'m', sub, fx: 'strike'｜'sink'｜'rise', key }]` `layout: 'stack'｜'row'` `keep` |
| `cards` | 并列的几件事 | `items: [{ cap, t, d, key }]` `perRow` |
| `steps` | 步骤、路径 | `items: [{ t, d, key }]` |
| `shot` | 界面截图：左边条目，右边截图聚光 | `image` `title` `note` `side: [{ t, d, key }]` `spots` |
| `figure` | 整幅图：架构图、流程图逐块聚光 | `image` `note` `spots: [[x, y, w, h]…]` `cues: ['词'…]` |
| `facts` | 至多四个硬数字，数到位 | `items: [{ big, cap, note, key, count: { to, from, decimals, prefix, suffix } }]`。写了 `count`，数字会从 `from` 数到 `to`，最后显示的是 `prefix ＋ to ＋ suffix`（取代 `big`），所以两处要写成同一个数 |
| `bars` | 一个对比：条形依次长出 | `cap` `bars: [{ lab, v, show, key }]` |
| `end` | 片尾：口号 ＋ 留资 | `slogan: [行…]` `cta` `mail` `qr` |

## 出现时刻怎么定

条目在配音**说到它**的时候出现：引擎在这一幕的讲稿里找条目的 `key`，找到的时刻就是出现时刻；找不到就在前后两条之间均分。不写 `key` 时的默认：`cards` `steps` `shot` `keywords` 用标题 `t`，`facts` 用说明 `cap`，`bars` 用标签 `lab`。

所以最省事的写法是：**讲稿里说的词，就是画面上条目的标题**。两边用词不同（画面写「答案带出处」，讲稿说的是「下面都标着出处」）时，给条目写 `key: '出处'`。

第一条最晚在 1.2 秒出现（开场白再长，画面也不空着）；当前讲到的那条描边高亮。
`keywords` 的词逐个出现时，已出现的那几个作为一组始终居中。

## 聚光框（shot / figure）

- `shot`：截图同名的 `.marks.json`（技能 `craft-prototype-shots` 生成）自动成为聚光位置，第 i 条 `side` 对应第 i 个标注。与配套 PPT 的编号框是同一份数据，编号一致。
- `figure`：`spots` 写每一块的位置（0–1 相对坐标），`cues` 写说到哪个词时圈出这一块；不写 `cues` 就一拍一块（第 0 拍看全图）。
- 大图全程不动，只有框在动。

## 配乐编制（music）

`intro` 前奏 · `tension` 难处（小调压着走）· `reflect` 复盘 · `build` 推起 · `full` 满编 · `tech` 偏科技 · `explain` 平稳讲解 · `deal` 轻快 · `cinema` 电影感重鼓 · `resolve` 收住。

常见编排：封面 `intro` → 难处 `tension` → 揭开办法 `build` → 功能讲解 `explain` 或 `tech` → 价值 `full` → 怎么开始 `deal` → 片尾 `resolve`。

## 手写的幕

需要现成页型做不了的画面（关系图、流动的数据、沿路径移动的镜头）时，写 `scenes/<幕 id>.js`。可以用 `KITLIB.timeline`、`KITLIB.cueOf` 复用「说到它时出现」的逻辑。写完同样先 `--qa` 看定格。
