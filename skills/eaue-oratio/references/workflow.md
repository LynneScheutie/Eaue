# 阶段入口

按下表定位当前编号的规则；表格用于查阅，执行以编号先后为准。所有产物留在任务目录，换会话先 `resume` 读检查点并核对文件。

| 阶段 | 步骤 | 按需读取 |
|---|---|---|
| 需求与结构 | 1–4 | [plan.md](plan.md) |
| 资料与核验 | 5–7 | [sources.md](sources.md) |
| 分节起草 | 8–10 | [format.md](format.md)、[draft.md](draft.md) |
| 语体与朗读打磨 | 11–16 | [revise.md](revise.md) |
| 交付与可选附件 | 17–18 | [delivery.md](delivery.md) |

新稿依次 1–18。已有稿在需求、文体档位和交付选项确认后从第 11 步进入，按 11–18 推进，事实与引语仍须补做第 5–7 步的两轮核验。

当前步骤内，可按小节或证据条目拆分互不依赖的查证、起草和打磨。各子任务只读共同输入，结果直接回传，或各写任务目录内的独立文件，禁止并发写同一共享文件。

主 agent 统一分配或核对 S 编号，检查当前步骤产物后写检查点。`stage` 填下一步所属阶段；`next` 写明下一步编号及动作；`files` 列出已落盘产物；`issues` 记录未解决事项。检查点只记决策与定位，不摘抄正文。

```sh
node scripts/stage.mjs init 项目父目录 request.json
node scripts/stage.mjs resume 任务目录
node scripts/stage.mjs checkpoint 任务目录 阶段 checkpoint-next.json
node scripts/compile.mjs 任务目录
node scripts/lint.mjs 任务目录
node scripts/export.mjs 任务目录 交付目录 [--large-print]
```

`request.json`：

| 字段 | 必填 | 说明 |
|---|---|---|
| `topic` | 是 | 题目或主题；已有稿时填现题 |
| `genre` | 是 | 文体，见[文体档案](plan.md#文体档案) |
| `words` | 二选一 | 目标字数，正整数 |
| `minutes` | 二选一 | 演讲时长，正数（分钟） |
| `mode` | 否 | `new`（默认）或 `existing` |
| `genre_profile` | 是 | 文体档位名，如「演讲稿·致辞体」 |
| `language` | 否 | `zh`（默认）`en` `ja` `ko` `mixed` |
| `audience` `venue` `tone` | 否 | 受众、场合、口吻 |
| `must_include` `avoid` | 否 | 必须包含、明确避开的内容 |
| `author` | 否 | 署名；交付前与 Word 署名核对 |

`job.json` 由第 4 步写入：`title`、`genre`、`author`、`words`、`minutes`、`pace`、`options`（`cue_card`、`slides_outline`、`large_print` 三个布尔值）、`status`（`draft`/`final`）。缺 `status: final` 不导出。

`article.json` 由 `compile` 生成：各节内容、引用解析结果、字数与时长统计、校验警告。正文改动后必须重新编译。

任务目录结构：

```
request.json  job.json  outline.json  article.txt  sources.md
article.json  checkpoint.json  audit.json
```

`outline.json` 含 `title`、`genre`、`sections[]`（`heading`、`purpose`、`words`）与 `total_words`。合稿后每节实际字数与分配偏差超过 25% 时，`compile` 报警告。

字数按汉字、假名、韩文音节、数字逐位加英文词数计；时长按 `pace` 折算。语速缺省：中文演讲 220、致辞 200、主持词 240、朗读稿 300（字/分）；英文 140 词/分，日文 300 字/分，韩文 280 字/分。验收：字数 ±10% 内，时长 ±15% 内。演讲类以时长为准，非演讲类以字数为准。