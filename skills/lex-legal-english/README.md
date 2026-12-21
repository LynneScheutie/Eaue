# Lex Legal English 法律英语实务与翻译

面向法科生（本科、法考、保研、竞赛）的法律英语学习技能：给定英文或中文法律文本（判决、合同条款、法律文章、作文），支持长难句与术语分析、英译中、中译英、英文法律写作与英文写作批改五种模式，拆解主干与语法结构、辨析术语误译、产出双语对照译文或写作成品，并生成 Anki 兼容术语卡。

## 能做什么

- 长难句拆解：找主干、拆从句与修饰成分、注释术语、给出参考译文。
- 法律翻译：逐段对照原文与译文，记录翻译说明；术语译名前后一致，避免常见误译。
- 英文法律写作：按 memo / essay / letter 文体起草，遵循 IRAC 与 memo 结构，附自审意见。
- 写作批改：逐条指出语法、搭配、术语、语气、结构问题，给出修改稿与理由。
- 术语沉淀：从 `\term` 与 `\card` 自动生成三列 Anki 兼容卡片，标签以 `lex-legal-english` 开头。
- 产出 `交付/法律英语笔记.md`、`交付/卡片.tsv`，任务目录另存 `english.json` 供复核衔接。

## 不适用什么

- 不做实时法律检索；不替代官方判决汇编、法律法规数据库核对案号、条文与页码。
- 不代写论文、起诉状、法律意见书等正式法律文书；文书实训请衔接 `lex-draft`，合同审阅请衔接 `lex-contract`。
- 不把未核验的条文、判决原话当作定论；拿不到原文时只做标注 `unverified` 的学习笔记，正式引用前必须核对。
- 翻译与写作仅供学习练习，不构成针对具体交易或案件的法律意见；中国法具体规范以现行官方文本为准。

## 安装

技能目录独立可拷贝，复制到对应 Agent 的技能目录即可使用。

通用 `.agents/skills/`：

```sh
cp -R skills/lex-legal-english .agents/skills/
```

Claude Code：

```sh
cp -R skills/lex-legal-english ~/.claude/skills/
```

OpenAI Codex：

```sh
cp -R skills/lex-legal-english ~/.codex/skills/
```

仓库根目录提供 `scripts/install-skills.mjs`，可一键安装到多个 Agent（查看支持列表与用法：`node scripts/install-skills.mjs --list`）：

```sh
node scripts/install-skills.mjs --agent all --skills lex-legal-english
```

运行脚本需要 Node.js ≥ 22，无第三方依赖。

## 示例对话

- 「这段英文保密条款帮我做法律英语精读：拆长难句主干、注释术语、给参考译文，并整理术语卡。」
- 「把这份中文合同条款译成规范英文，注意法律搭配；再批改我写的英文 memo，逐条指出问题并给修改稿。」

## 工作流与脚本命令

五步闭环：①准入校验 → ②建档 → ③起草 → ④脚本编译校验 → ⑤交付与学习闭环。

1. 在任务目录放入 `text.md`（待处理文本），按 `references/format.md` 起草 `notes.md`，按 `references/sources.md` 登记 `sources.md` 台账，学习需求写入 `request.md`。
2. 运行编译校验：

```sh
node scripts/compile.mjs 任务目录
```

校验通过后生成 `交付/法律英语笔记.md`、`交付/卡片.tsv`，并在任务目录写出 `english.json`。校验不通过退出 1 且不写交付文件；用法或路径错误退出 2。

```sh
node scripts/compile.mjs --help
```

3. 交付目录只放成品；台账、草稿与 `english.json` 留在任务目录。术语卡可导入间隔重复工具，衔接 `lex-drill` 刷题复盘与 `lex-plan` 复习排程。

## 目录

| 路径 | 内容 |
|---|---|
| `SKILL.md` | 技能入口：五步闭环、输入门槛、字段与硬门槛 |
| `README.md` | 本文件：用途、安装、工作流与目录说明 |
| `agents/openai.yaml` | OpenAI 界面元数据 |
| `plugin.json` | 插件清单与扩展接口信息 |
| `references/format.md` | 纯文本标记语法、字段示例、归一化规则与 TSV 格式 |
| `references/legal-english.md` | 基础术语、拉丁语词、合同常用语、误译清单、翻译原则与写作结构 |
| `references/sources.md` | 来源优先级、台账格式与核验红线 |
| `scripts/compile.mjs` | 解析、校验、编译与交付产出 |
| `examples/task/` | 一套可直接编译跑通的示例任务（英文合同条款精读） |
| `tests/` | `node --test` 用例：端到端、硬门槛、确定性与退出码 |

## 测试

```sh
npm test
```

测试复制 `examples/task` 到临时目录后运行，不修改示例原件；覆盖示例端到端成功、五种模式最小合法样例、各类硬门槛失败、两次编译字节一致、CLI 退出码，以及词数统计、归一化匹配与术语一致性域逻辑单测。

## 声明

本技能是学习辅助，不构成法律意见；法条、案号、文献以官方文本为准。
