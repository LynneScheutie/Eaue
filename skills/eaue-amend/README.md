# Lex Amend 条文对照

面向法科生（本科、法考、保研、竞赛）的新旧条文对照与修法影响分析技能：给定旧版与新版法律文本，先逐条切分并完整覆盖、不漏条，再判定每条变动属于新增、删除、实质修改、文字调整还是位置调整，按构成要件、法律效果、程序、举证与溯及力角度分析修法影响，核对依据台账，最后生成不漏条的修法对照表、影响说明与 Anki 兼容学习卡片。

## 能做什么

- 按条号切分旧版、新版文本，校验覆盖完整：漏条、重复引用都会报错并列出条号。
- 判定五类变动：新增、删除、实质修改、文字调整、位置调整，并核对摘录与原文一致。
- 从构成要件、法律效果、程序、举证、溯及力、既有案例角度梳理修法影响。
- 校验依据台账：悬空引用、`not_found` 充当依据、台账列数与枚举非法均报错；`unverified` 汇总提示。
- 产出 `交付/修法对照表.md`（概览 → 变动总表 → 逐条对照 → 学习卡片清单）、`交付/卡片.tsv`（三列 Anki 兼容），任务目录另存 `amend.json` 供复核衔接。

## 不适用什么

- 不做实时法律检索；不替代官方数据库核对法条、案号与文献。
- 不代写论文、案例鉴定式作业或法律意见书；案例研习请衔接 `eaue-case`，刷题复盘请衔接 `eaue-drill`。
- 不把未核验的学说、判例当作定论；拿不到原文的内容标 `unverified` 或「待核验」，正式引用前必须核对。
- 本技能是学习辅助，不构成法律意见；法条、案号、文献以官方文本为准。

## 安装

技能目录独立可拷贝，复制到对应 Agent 的技能目录即可使用。

通用 `.agents/skills/`：

```sh
cp -R skills/eaue-amend .agents/skills/
```

Claude Code：

```sh
cp -R skills/eaue-amend ~/.claude/skills/
```

OpenAI Codex：

```sh
cp -R skills/eaue-amend ~/.codex/skills/
```

仓库根目录提供 `scripts/install-skills.mjs`，可一键安装到多个 Agent（查看支持列表与用法：`node scripts/install-skills.mjs --list`）：

```sh
node scripts/install-skills.mjs --agent all --skills eaue-amend
```

运行脚本需要 Node.js ≥ 22，无第三方依赖。

## 示例对话

- 「这是某条例 2024 版和 2026 版的条文，帮我做新旧条文对照，分析修法影响并出一套卡片。」
- 「梳理这部法律修订前后的变化：哪些是新增、哪些废止、哪些只是措辞调整，漏条要指出来。」

## 工作流与脚本命令

五步闭环：①准入校验 → ②建档 → ③起草 → ④脚本编译校验 → ⑤交付与学习闭环。

1. 在任务目录放入 `old.txt`（旧版条文，首行可写 `法律名|版本`）与 `new.txt`（新版条文，格式相同）。
2. 按 `references/format.md` 起草 `amend.md`，按 `references/sources.md` 登记 `sources.md` 台账。
3. 运行编译校验：

```sh
node scripts/compile.mjs 任务目录
```

校验通过后生成 `交付/修法对照表.md`、`交付/卡片.tsv`，并在任务目录写出 `amend.json`。校验不通过退出 1，残留交付先清空，不写任何交付文件；用法或路径错误退出 2。

```sh
node scripts/compile.mjs --help
```

## 目录

| 路径 | 内容 |
|---|---|
| `SKILL.md` | 技能入口：五步闭环、输入门槛、字段与硬门槛 |
| `README.md` | 本文件：用途、安装、工作流与目录说明 |
| `agents/openai.yaml` | OpenAI 界面元数据 |
| `plugin.json` | 插件清单与扩展接口信息 |
| `references/format.md` | 纯文本标记语法、字段示例、归一化口径 |
| `references/diff-method.md` | 条文切分、五类变动标准、实质修改与文字调整界线、影响角度 |
| `references/sources.md` | 来源优先级、台账格式与核验状态规则 |
| `scripts/compile.mjs` | 解析、校验、编译与交付产出 |
| `scripts/core.mjs` | 条号切分、归一化、配对与校验域逻辑 |
| `examples/task/` | 一套可直接编译跑通的教学示例（虚构条例，非真实法律） |
| `tests/` | `node --test` 用例：端到端、覆盖完整、摘录匹配、确定性与退出码 |

## 测试

```sh
npm test
```

测试复制 `examples/task` 到临时目录后运行，不修改示例原件；覆盖示例端到端成功、漏条与重复引用、摘录找不到、类型与内容不一致、依据悬空与 `not_found`、卡片数量与列数、两次编译字节一致、CLI 退出码，以及条号解析与归一化函数单测。

## 声明

本技能是学习辅助，不构成法律意见；法条、案号、文献以官方文本为准。
