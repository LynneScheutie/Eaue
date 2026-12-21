# Lex Commonlaw 英美法判例与法律英语

面向法科生（本科、法考、保研、竞赛）的英美法判例阅读技能：给定英文判决文本或摘录，按 IRAC 结构制作 case brief，区分 holding 与 dicta，梳理普通法先例规则，整理法律英语术语与拉丁语句式，并对照中国法制度写比较观察，最终产出中英对照摘要、术语表与 Anki 兼容术语卡。

## 能做什么

- 按 IRAC（Issue / Rule / Application / Holding）拆解判例，把规则与本案事实分开表述。
- 提炼 ratio decidendi 与 obiter dicta，记录多数意见、协同意见与异议意见的差异。
- 梳理遵循先例、约束性与说服性权威、区分与推翻先例等普通法规则。
- 整理法律英语术语、拉丁语短语与判决常用句式，生成三列 Anki 兼容术语卡。
- 做中国法比较观察：对应侵权一般条款、违约可预见规则等制度，说明体例与适用方法差异。
- 产出 `交付/case-brief.md`、`交付/术语卡.tsv`，任务目录另存 `brief.json` 供复核衔接。

## 不适用什么

- 不做实时法律检索；不替代官方判例汇编、法律法规数据库核对案号、页码与条文。
- 不代写论文、法律意见书或模拟法庭文稿；案例研习请衔接 `lex-case`，判例评释请衔接 `lex-comment`。
- 不把未核验的案情、判决原话当作定论；拿不到原文时只做标注 `unverified` 的检索笔记，正式引用前必须核对。
- 比较观察仅作学习映照，不评价制度优劣；中国法具体规范以现行官方文本为准。

## 安装

技能目录独立可拷贝，复制到对应 Agent 的技能目录即可使用。

通用 `.agents/skills/`：

```sh
cp -R skills/eaue-commonlaw .agents/skills/
```

Claude Code：

```sh
cp -R skills/eaue-commonlaw ~/.claude/skills/
```

OpenAI Codex：

```sh
cp -R skills/eaue-commonlaw ~/.codex/skills/
```

仓库根目录提供 `scripts/install-skills.mjs`，可一键安装到多个 Agent（查看支持列表与用法：`node scripts/install-skills.mjs --list`）。运行脚本需要 Node.js ≥ 22，无第三方依赖。

## 示例对话

- 「帮我做一份 Donoghue v Stevenson 的 case brief，按 IRAC 整理推理，区分 holding 与 dicta，并整理法律英语术语。」
- 「读这段美国判决摘录，归纳争点、规则与裁判结论，列出里面的法律英语术语和拉丁语表达。」

## 工作流与脚本命令

五步闭环：①准入校验 → ②建档 → ③起草 → ④脚本编译校验 → ⑤交付与学习闭环。

1. 在任务目录放入 `source.md`（判决摘录或案件背景），按 `references/format.md` 起草 `notes.md`，按 `references/sources.md` 登记 `sources.md` 台账。
2. 运行编译校验：

```sh
node scripts/compile.mjs 任务目录
```

校验通过后生成 `交付/case-brief.md`、`交付/术语卡.tsv`，并在任务目录写出 `brief.json`。校验不通过退出 1 且不写交付文件；用法或路径错误退出 2。

```sh
node scripts/compile.mjs --help
```

3. 交付目录只放成品；台账、草稿与 `brief.json` 留在任务目录。术语卡可导入间隔重复工具，衔接 `lex-drill` 刷题复盘与 `lex-plan` 复习排程。

## 目录

| 路径 | 内容 |
|---|---|
| `SKILL.md` | 技能入口：五步闭环、输入门槛、字段与硬门槛 |
| `README.md` | 本文件：用途、安装、工作流与目录说明 |
| `agents/openai.yaml` | OpenAI 界面元数据 |
| `plugin.json` | 插件清单与扩展接口信息 |
| `references/format.md` | 纯文本标记语法、字段示例与 TSV 格式 |
| `references/irac.md` | IRAC/CRAC、ratio 与 dicta、普通法先例规则 |
| `references/legal-english.md` | 法律英语术语、拉丁语短语与判决句式 |
| `references/sources.md` | 来源优先级、台账格式与核验红线 |
| `scripts/compile.mjs` | 解析、校验、编译与交付产出 |
| `examples/task/` | 一套可直接编译跑通的示例任务（Donoghue v Stevenson） |
| `tests/` | `node --test` 用例：端到端、硬门槛、确定性与退出码 |

## 测试

```sh
npm test
```

测试复制 `examples/task` 到临时目录后运行，不修改示例原件；覆盖示例端到端成功、IRAC 字段缺失、推理步骤编号断裂、术语不足、引证为空或格式非法、悬空与 `not_found` 依据、卡片单元格非法、两次编译字节一致、CLI 退出码，以及引证格式与 TSV 域逻辑单测。

## 声明

本技能是学习辅助，不构成法律意见；法条、案号、文献以官方文本为准。
