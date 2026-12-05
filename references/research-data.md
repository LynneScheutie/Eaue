# research.json（编译产物）

这个文件由 `compile` 从 `paper.tex`、`sources.md`、`audit.md` 生成，**不手写、不手改**。写作格式见 [paper.tex](paper-tex.md)，来源与核验格式见 [台账](ledger.md)。

```sh
node scripts/compile.mjs 任务目录
```

## 用途

- 抽样与润色：`workflow.mjs sample`、`stage.mjs prose`、`stage.mjs apply` 可直接读 `.tex`，不必先编译。
- 导出：`build-paper.mjs` 和 `workflow.mjs export` 读 `research.json`。
- 版面核验：`check-drift.mjs` 读交付目录里的 `paper.json` 快照。

## 结构

必填字段 `title, abstract, keywords[], research_question, thesis, thesis_claims[], state, sections[], sources[], search_log[], limitations[]`。完成稿 `final` 的命题需要 C 号支撑；审阅稿 `review` 要记具体限界。可选 `subtitle, author（仅自稿）, target_words, format`。

`sections[]` 每章含 `heading, paragraphs[]`；段落是散文与论点的混合数组，散文为字符串，论点为：

```json
{"id":"C1","type":"fact","text":"…","evidence":[{"source":"S1","relation":"support","locator":"第32页"}]}
```

- `fact` 用于事实与数值，`quote` 用于直接引文（须 fulltext），`inference` 用 `premises[]` 记前提 C 号。
- 本文顺次编号：C1 起按出现顺序，S1 起按首次引用顺序。`compile` 已按位置重排，台账写最终编号。
- `relation` 取 support / qualify / counter。同一出处的多个定位合并。
- 没有 `counter` 时 `limitations` 须写明「未发现可核实的外部反证」。

## 输出设置

Word 两版为表题 16、著者 14、正文与摘要标题 12、脚注文献 10.5pt。`format` 可设 `statusLabel`（final 时设为 null 可隐藏）、`abstractLabel`、`keywordLabel`、`keywordSeparator`、`limitationsHeading`。

两版的差别：

| 项目 | 研究版 | 提交版 |
|---|---|---|
| 参考文献编号 | `[S1]` 内部编号 | `【1】` 起连续编号 |
| 页下脚注 | 带 C 号、证据关系及完整引注 | 使用原生连续脚注，每次写全出处与定位，转述加“参见” |
| 研究局限 | 保留 | 不写 |
| 字数行 | 有 | 无 |
| 核对链接与作业备忘 | 有 | 无 |

提出版去掉内部编号、作业备忘和链接，保留书志、位置与 DOI。

- `--east-asian-font` 指定字体。`--layout-verified` 仅在同一条件下核过两版全页后使用，否则在记录版、HTML 和公开 JSON 加注记。
- DOI 登记信息联网核对，更新 `--doi-cache` 指定位置或输入旁的 `.eaue-cache.json`。仅在无法联网时用缓存复查；不一致即停止。`--offline` 仍校验书志、核对记录与文件哈希。
- 复查用 `node scripts/check-drift.mjs 输出目录`。指纹变化或指定 `--full` 时重建并比对段落与脚注。
