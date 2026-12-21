# Lex Case 案例研习

面向法科生的案例研习技能：把判决书、裁判节选或案例题干整理成案例速览与鉴定式分析笔记，梳理争点、裁判逻辑、请求权基础或罪名检索、逐项涵摄、反方意见与疑点，并生成 Anki 兼容学习卡片。

## 能做什么

- **案例速览（brief）**：梳理案情时间轴、本案争点、裁判要旨与理由链，适合通读、课堂汇报与法考主观题热身。
- **鉴定式分析（Gutachten）**：民事做请求权基础检索（合同、类合同、物权、不当得利、侵权等），刑事做犯罪审查（三阶层或四要件）；列多个候选、逐一排除，再拆构成要件逐项涵摄。
- **学习卡片**：从要点生成三列 Anki 兼容 TSV，可交给刷题复盘技能排间隔复习。
- **来源台账**：法条、裁判文书、学理观点逐条登记核验状态；未核验与未找到原文的来源在交付物中如实提示。

## 不适用什么

- 不替代正式法律意见；不针对具体在审案件出具诉讼策略。
- 不联网检索数据库；检索记录由使用者如实填写，技能不声称已实时核对裁判文书。
- 不做论文写作、法条逐字精读、模拟法庭提纲等任务（对应套件内其他技能）。

## 安装

本技能目录独立可拷贝，放入任意 Agent 的技能目录即可使用。

通用位置：

```sh
# 项目内通用技能目录（Codex、Gemini CLI、opencode、dsh 等均可读取）
cp -R skills/eaue-case .agents/skills/
```

各 Agent 用户级目录：

```sh
# Claude Code
cp -R skills/eaue-case ~/.claude/skills/

# OpenAI Codex
cp -R skills/eaue-case ~/.codex/skills/
```

仓库根提供一键安装脚本，可同时装到多个 Agent：

```sh
node scripts/install-skills.mjs --agent all --skills eaue-case
node scripts/install-skills.mjs --project . --skills eaue-case --dry-run
```

运行需要 Node.js 22；脚本仅使用 `node:` 内置模块，不联网、不安装第三方依赖。

## 示例对话

**对话一：案例速览**

> 请研习这份买卖合同纠纷判决书节选，用于课堂汇报，先给案情、争点和裁判要旨。

技能读取 `material.md`，在 `case.md` 中建档，经 `compile.mjs` 校验后产出 `交付/案例研习.md` 与 `交付/卡片.tsv`。

**对话二：鉴定式作业**

> 按鉴定式分析这个案例：先检索可能的请求权基础并说明排除理由，再逐项涵摄构成要件，存疑的地方标出来。

技能按 `gutachten` 模式组织请求权检索表与涵摄表，区分满足、不满足、存疑三种结论，并整理反方意见与证据疑点。

## 工作流与脚本命令

1. **准入校验**：核对案例材料或案号来源；缺输入只问一次，仍缺则停止。
2. **建档**：在任务目录写 `case.md`、`sources.md`，原始材料存 `material.md`。
3. **起草**：按 `references/format.md` 标记语法写正文，依据用 `[S1@定位]` 标注。
4. **编译校验**：

```sh
node scripts/compile.mjs <任务目录>
```

校验不通过退出 1 且不落盘；通过后写出 `交付/案例研习.md`、`交付/卡片.tsv` 与 `case.json`。

```sh
node scripts/compile.mjs --help   # 查看用法，退出 0
```

5. **交付闭环**：回复交付物路径、结论摘要、核验清单与复习建议。

## 目录结构

| 路径 | 内容 |
|---|---|
| `SKILL.md` | 技能入口：五步闭环、硬门槛与运行环境 |
| `README.md` | 本文件 |
| `agents/openai.yaml` | OpenAI 接口展示信息 |
| `plugin.json` | 插件元数据与接口描述 |
| `package.json` | 包元数据与测试命令 |
| `references/format.md` | `case.md` 标记语法、最小示例与禁止事项 |
| `references/gutachten.md` | 请求权检索顺序、涵摄步骤、刑事框架、常见谬误 |
| `references/sources.md` | 台账字段、枚举、两轮核验与案例材料要求 |
| `scripts/compile.mjs` | 编译入口：校验、渲染、写出交付物 |
| `scripts/core.mjs` | 解析、校验规则与交付物渲染逻辑 |
| `examples/task/` | 一套可直接编译的教学示例（民事买卖合同纠纷） |
| `tests/` | `node --test` 用例：端到端、硬门槛失败、确定性、域逻辑 |

## 测试

```sh
npm test
```

测试在临时目录复制示例任务后运行 CLI，不修改 `examples/` 原件，不依赖网络。

## 声明

本技能是学习辅助，不构成法律意见；法条、案号、文献以官方文本为准。教学示例中的当事人、案号与金额均已匿名化，不对应任何真实在审案件。
