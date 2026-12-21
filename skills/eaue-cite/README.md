# Lex Cite 法学引注与格式校对

面向法科生的引注校对技能：核对文稿脚注与参考文献的一一对应、各类文献必备要素是否齐全、规范引注是否包含关键要素，按《法学引注手册》第二版体例生成校对报告、规范化文稿与结构化引注台账；可选 GB/T 7714 顺序编码制要素顺序提示。

## 能做什么

- **脚注对应核对**：正文 `[^N]` 与台账 `\note{N#}` 双向校验，缺登记、多登记、编号跳号都会被指出。
- **要素齐全性检查**：按专著、期刊论文、裁判文书、法律法规、网络资源五类核对必备字段；缺失项可由 `\issue` 登记为待补问题，并在校对报告中逐条列出。
- **规范引注校验**：检查 `\norm` 规范化引注是否包含作者、题名、年份、页码等关键要素；按所选体例生成参考文献表。
- **台账合规校验**：`sources.md` 十列与枚举合法；悬空 S 号、`not_found` 当依据报错；`unverified` 来源汇总提示，要求回到官方原文复核。
- **交付物**：`交付/引注校对报告.md`（检查总览、逐条问题、参考文献表）、`交付/规范化文稿.md`（脚注编号展开 + 文末参考文献表）、`cite.json`。

## 不适用什么

- 不替代正式法律意见；不针对具体在审案件出具诉讼策略。
- 不联网检索数据库；台账中的核验状态由使用者如实填写，技能不声称已实时核对裁判文书或文献。
- 不展开 Bluebook、ALWD 等域外体例；`--style gbt7714` 仅作顺序编码制要素顺序提示。
- 不代写论文正文；文稿内容的学术观点与论证由作者负责，本技能只做引注与格式层面的校对。

## 安装

本技能目录独立可拷贝，放入任意 Agent 的技能目录即可使用。

通用位置：

```sh
# 项目内通用技能目录（Codex、Gemini CLI、opencode、dsh 等均可读取）
cp -R skills/eaue-cite .agents/skills/
```

各 Agent 用户级目录：

```sh
# Claude Code
cp -R skills/eaue-cite ~/.claude/skills/

# OpenAI Codex
cp -R skills/eaue-cite ~/.codex/skills/
```

仓库根提供一键安装脚本，可同时装到多个 Agent：

```sh
node scripts/install-skills.mjs --agent all --skills eaue-cite
node scripts/install-skills.mjs --project . --skills eaue-cite --dry-run
```

运行需要 Node.js 22；脚本仅使用 `node:` 内置模块，不联网、不安装第三方依赖。

## 示例对话

**对话一：课程论文引注校对**

> 帮我校对这篇课程论文的脚注和参考文献，看看要素齐不齐、格式规不规范。

技能读取 `manuscript.md` 与 `refs.md`，经 `compile.mjs` 校验后产出 `交付/引注校对报告.md` 与 `交付/规范化文稿.md`；缺期数、缺页码等待补项在报告中逐条列出。

**对话二：切换顺序编码制提示**

> 这篇要投的期刊用 GB/T 7714 顺序编码制，按那个体例检查要素顺序。

运行时加 `--style gbt7714`，报告与台账记录所选体例；要素顺序按顺序编码制提示，不替代目标期刊细则。

## 工作流与脚本命令

1. **准入校验**：核对待校对文稿与引注台账；缺输入只问一次，仍缺则停止。
2. **建档**：在任务目录写 `manuscript.md`、`refs.md`、`sources.md`，原始材料留存。
3. **起草**：按 `references/format.md` 标记语法登记引注类型、字段、规范引注与遗留问题；依据用 `[S1@定位]` 标注。
4. **编译校验**：

```sh
node scripts/compile.mjs <任务目录>
node scripts/compile.mjs <任务目录> --style gbt7714
```

校验不通过退出 1 且不落盘；通过后写出 `交付/引注校对报告.md`、`交付/规范化文稿.md` 与 `cite.json`。

```sh
node scripts/compile.mjs --help   # 查看用法，退出 0
```

5. **交付闭环**：回复交付物路径、校对结论摘要、未核验清单与待补引注问题。

## 目录结构

| 路径 | 内容 |
|---|---|
| `SKILL.md` | 技能入口：五步闭环、硬门槛与运行环境 |
| `README.md` | 本文件 |
| `agents/openai.yaml` | OpenAI 接口展示信息 |
| `plugin.json` | 插件元数据与接口描述 |
| `package.json` | 包元数据与测试命令 |
| `references/format.md` | 文稿与台账标记语法、最小示例与禁止事项 |
| `references/citation-rules.md` | 各类文献必备要素、规范示例、常见错误与对应规则 |
| `references/sources.md` | 台账字段、枚举、核验状态与示例文献要求 |
| `scripts/compile.mjs` | 编译入口：校验、渲染、写出交付物 |
| `scripts/core.mjs` | 解析、校验规则与交付物渲染逻辑 |
| `examples/task/` | 一套可直接编译的教学示例（AI 训练数据著作权小论文） |
| `tests/` | `node --test` 用例：端到端、硬门槛失败、确定性、域逻辑 |

## 测试

```sh
npm test
```

测试在临时目录复制示例任务后运行 CLI，不修改 `examples/` 原件，不依赖网络。

## 声明

本技能是学习辅助，不构成法律意见；法条、案号、文献以官方文本为准。教学示例中的作者、当事人、案号与页码均为化名或匿名化处理，正式引用前须回到官方原文复核。
