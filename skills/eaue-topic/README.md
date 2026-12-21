# Lex Topic 选题与文献综述

面向法科生的选题与文献综述技能：把学科方向或兴趣主题整理成候选选题打分表、文献矩阵与研究缺口，提炼研究问题、框架、方法、章节大纲和时间安排，产出可衔接论文写作的开题报告。

## 能做什么

- **候选选题打分**：围绕方向生成 5–8 个候选，按新颖性、可行性、资料可得性、写作难度四维评估，按权重排序并给出首选题目建议。
- **文献矩阵**：逐条登记作者、题名、出处、年份、类型、核心观点、研究方法、与本题关系和缺口，识别已有研究的共识、分歧与未解决问题。
- **开题报告**：提炼主研究问题与子问题，搭研究框架与章节大纲，安排时间进度，列出风险与应对，并形成交给论文写作技能的衔接说明。
- **来源台账**：法条、司法解释、案例、论文与报告逐条登记核验状态；未核验与未找到原文的来源在交付物中如实提示。

## 不适用什么

- 不替代正式法律意见；不针对具体在审案件出具诉讼策略。
- 不联网检索数据库；文献与案例由使用者如实登记，技能不声称已实时核对裁判文书。
- 不做论文正文写作、案例鉴定式分析、法条逐字精读等任务（对应套件内其他技能）。

## 安装

本技能目录独立可拷贝，放入任意 Agent 的技能目录即可使用。

通用位置：

```sh
# 项目内通用技能目录（Codex、Gemini CLI、opencode、dsh 等均可读取）
cp -R skills/eaue-topic .agents/skills/
```

各 Agent 用户级目录：

```sh
# Claude Code
cp -R skills/eaue-topic ~/.claude/skills/

# OpenAI Codex
cp -R skills/eaue-topic ~/.codex/skills/
```

仓库根提供一键安装脚本，可同时装到多个 Agent：

```sh
node scripts/install-skills.mjs --agent all --skills eaue-topic
node scripts/install-skills.mjs --project . --skills eaue-topic --dry-run
```

运行需要 Node.js 22；脚本仅使用 `node:` 内置模块，不联网、不安装第三方依赖。

## 示例对话

**对话一：课程论文选题**

> 我想写 AI 训练数据与知识产权方向的课程论文，五千字左右，帮我列几个候选并比较可行性。

技能在 `topics.md` 建档打分，在 `literature.md` 整理文献矩阵，经 `compile.mjs` 校验后产出 `交付/开题报告.md`。

**对话二：挑战杯开题**

> 这个题目要参加挑战杯，帮我把研究问题、文献缺口、框架和章节大纲理出来，标明风险和时间安排。

技能按 `proposal.md` 组织主问题与子问题、研究缺口、框架、方法、大纲、时间线与风险应对，并在 `\next{}` 中写明交接论文写作所需的题目、字数与材料清单。

## 工作流与脚本命令

1. **准入校验**：核对方向或主题；用途、字数、日期可选；缺输入只问一次，仍缺则停止。
2. **建档**：在任务目录写 `request.md`、`topics.md`、`literature.md`、`proposal.md`、`sources.md`。
3. **起草**：按 `references/format.md` 标记语法写正文，依据用 `[S1@定位]` 标注。
4. **打分排序**：

```sh
node scripts/score.mjs <任务目录> [--weights n,f,d,w]
```

默认权重为新颖性 0.30、可行性 0.30、资料可得性 0.25、写作难度 0.15；写作难度按 `6 − 分值` 折成易度计入。结果写入 `topics.json`，stdout 打印排序表。

5. **编译校验**：

```sh
node scripts/compile.mjs <任务目录>
```

校验不通过退出 1 且不落盘；通过后写出 `交付/开题报告.md` 与 `proposal.json`。

```sh
node scripts/score.mjs --help    # 查看打分用法，退出 0
node scripts/compile.mjs --help  # 查看编译用法，退出 0
```

6. **交付闭环**：回复交付物路径、选题排序、核验清单与下一步建议。

## 目录结构

| 路径 | 内容 |
|---|---|
| `SKILL.md` | 技能入口：五步闭环、硬门槛与运行环境 |
| `README.md` | 本文件 |
| `agents/openai.yaml` | OpenAI 接口展示信息 |
| `plugin.json` | 插件元数据与接口描述 |
| `package.json` | 包元数据与测试命令 |
| `references/format.md` | 工作件标记语法、打分公式与手工校验清单 |
| `references/topic-method.md` | 选题维度、研究问题标准、缺口识别、综述组织 |
| `references/sources.md` | 台账字段、枚举、核验优先级与引用规则 |
| `scripts/score.mjs` | 候选选题打分、排序与 `topics.json` 生成 |
| `scripts/compile.mjs` | 编译入口：校验、渲染、写出交付物 |
| `scripts/core.mjs` | 解析、校验规则与交付物渲染逻辑 |
| `examples/task/` | 一套可直接编译的教学示例（AI 训练数据与知识产权） |
| `tests/` | `node --test` 用例：端到端、硬门槛失败、确定性、域逻辑 |

## 测试

```sh
npm test
```

测试在临时目录复制示例任务后运行 CLI，不修改 `examples/` 原件，不依赖网络。

## 声明

本技能是学习辅助，不构成法律意见；法条、案号、文献以官方文本为准。教学示例中的作者、期刊、案例与数据均为示例或已匿名化，不对应真实出处与在审案件。
