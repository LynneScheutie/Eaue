# Lex Read 判例与论文精读

面向法科生的论文与判例精读技能：把可读文本（论文节选、判决书、著作章节）整理成康奈尔式笔记、论证地图、批判评价、可迁移清单与 Anki 兼容卡片，支持课程精读、读书报告、组会汇报与写作借鉴。

## 能做什么

- **论文精读**：提炼阅读问题、核心论点与论证链条，厘清关键概念、论证方法与材料证据。
- **判例精读**：拆解争点、裁判理由与关键事实，侧重裁判逻辑梳理。
- **批判评价**：按「评价—理由—反驳」形成有据可依的意见，未核验来源在交付物中显式提示。
- **卡片输出**：三列 Anki 兼容 TSV（正面、背面、标签），标签以 `eaue-read` 开头，可交给其他技能调度复习。

## 不适用什么

- 不做请求权基础或犯罪构成的鉴定式涵摄（见 `lex-case`）。
- 不做检索日志、检索式设计与类案检索报告（见 `lex-search`）。
- 不虚构裁判要旨、案号、页码、期刊名称或 DOI；拿不到原文的内容标 `unverified`，不作为定论引用。
- 只有标题、没有原文时，技能会先请求原文；仍无原文则停止，不凭印象补写。

## 安装

技能目录独立可拷贝，复制到对应 Agent 的技能目录即可使用。

通用 Agent 目录：

```sh
mkdir -p .agents/skills
cp -R skills/eaue-read .agents/skills/
```

Claude Code：

```sh
mkdir -p ~/.claude/skills
cp -R skills/eaue-read ~/.claude/skills/
```

Codex：

```sh
mkdir -p ~/.codex/skills
cp -R skills/eaue-read ~/.codex/skills/
```

仓库根目录提供一键安装脚本，可把技能装到多个 Agent 的技能目录：

```sh
node scripts/install-skills.mjs --agent all --skills eaue-read --dry-run
```

运行环境：Node.js 22；脚本无第三方依赖，不联网；跨 macOS / Linux / Windows 运行。

## 示例对话

1. 用户：「帮我精读这篇关于类案检索与相似性判断的论文节选，用作课程读书报告。」
   → 技能核对原文后建档，按康奈尔结构拆解论证地图，形成批判评价与卡片，编译交付精读笔记。

2. 用户：「这份判决书帮我拆一下裁判逻辑，看看法院怎么把事实涵摄到规范之下。」
   → 进入 `judgment` 模式，梳理争点、裁判理由与关键事实；不写成鉴定式作业。

## 工作流与脚本命令

五步闭环：

1. **准入校验**：核对是否有可读原文；缺原文只问一次，仍缺则停止。
2. **建档**：在任务目录写 `source.md`（原文摘录）、`notes.md`（精读笔记）、`sources.md`（来源台账）。
3. **起草**：按 `references/format.md` 的标记语法写纯文本，依据只留位置标记。
4. **脚本编译校验**：运行编译脚本，硬门槛通过后写出交付物；不通过则不落盘。
5. **交付与学习闭环**：交付成品，给出结论摘要、核验清单与下一步复习建议。

编译命令：

```sh
node scripts/compile.mjs 任务目录
node scripts/compile.mjs --help
```

退出码：`0` 成功；`1` 校验不通过（不写交付文件）；`2` 用法或路径错误。

## 目录

| 路径 | 内容 |
|---|---|
| `SKILL.md` | 技能入口：准入、建档、起草、编译、交付闭环 |
| `README.md` | 本文件：简介、适用范围、安装与工作流 |
| `agents/openai.yaml` | Agent 接口元信息 |
| `plugin.json` | 插件清单与接口展示名 |
| `references/format.md` | `notes.md` 标记语法与编译结果说明 |
| `references/cornell.md` | 康奈尔笔记、论证地图、批判性阅读清单 |
| `references/sources.md` | 来源台账字段、核验状态与引用纪律 |
| `scripts/compile.mjs` | 解析、硬门槛校验与交付物渲染 |
| `examples/task/` | 一套可直接编译的教学示例任务 |
| `tests/` | `node --test` 用例 |

## 测试

```sh
npm test
```

测试覆盖：示例端到端编译成功、硬门槛失败且不落盘、同一输入两次编译产物字节一致、台账与卡片域逻辑校验。

## 声明

本技能是学习辅助，不构成法律意见；法条、案号、文献以官方文本为准。
