# 润色、审查与抽样 · 第 9–19 步

- **9** 按章逐批用 Humanizer 短规则润色。
- **10–11** 按章找未证断言、过度外推、因果跳跃和最强反例。只核对受影响命题与证据，修订后更新 brief 与 audit。
- **12** 按 [证据规则](sources.md) 补查 20% 候选。
- **13** 对修订稿再按章用 Humanizer 润色。保存当轮抽样前的稿件。
- **14–17** 运行 sample。生成 20-bit 旧种子，按字素打乱题目副本，以其 UTF-8 SHA-256 作新种子。只计非空正文自然段，由新种子无放回抽 40%，四舍五入且至少一段。
- **18** 每章只对抽中的段落用 Humanizer 润色。可读同章相邻只读段落。留存抽样计划和原稿。
- **19** 分章疏通语句、修病句和指代。改变论点或解释后重核。已有稿用此轮结果作为第二轮第 13 步的输入。


## Humanizer 短规则

依据 [Humanizer-zh](../../../upstream/humanizer-zh/SKILL.md) 的保真和语义复查方法。先识别段落用途，删空泛铺垫与重复，修歧义和生硬衔接。保留作者语气、归因、否定、范围、条件、时态与不确定程度。已通顺的句子可保留。输出补丁前逐条对照。第 19 步采用 [Academic Humanizer](../../../upstream/academic-humanizer-zh/SKILL.md) 的正式中文校订边界，只修表达问题，保留术语、论证和数据。

```sh
node scripts/workflow.mjs sample 任务目录/当轮稿.json 任务目录/sample.json
node scripts/stage.mjs prose 任务目录 当轮稿.tex 章号 --plan sample.json --compact
node scripts/stage.mjs apply 任务目录 当轮稿.tex edits.json 修订稿.tex --plan sample.json
```

`prose` 和 `apply` 直接接受 `.tex`。补丁按 `section, paragraph, fragment` 定位散文片段，改完重新渲染整个文件，`\claim`、`\src`、`\pre`、`\label`、`\note` 逐字保留。补丁试图增删或改写这四个命令时报错，来源和页码只能改台账。

第 9、13、19 步省略 `--plan` 和 `--compact`。每章读取本章 `brief` 与 `prose`，论证核对时按需加读本章 `evidence`。返回 `nextOffset` 时用 `--offset 数字` 续读。第 18 步若视图有顶层 `context`，按 `items[].context` 的段号在同页查相邻段落；否则直接读取 `items[].context` 中的段落。

只编辑标为 `editable` 的目标片段。各批按 `section, paragraph, fragment, text` 提交补丁，汇总后对同一快照执行一次 `apply`。直接引文、具体引注、数据、标题及来源元数据保持原样。无需修改时提交空补丁。
