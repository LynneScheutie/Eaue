# Lex Contract 合同审阅

面向法科生的合同审阅与修改技能：把合同全文或条款节选整理成逐条风险记录，识别风险点、评估可能后果、匹配法律依据，给出修改建议与示范条文，形成合同审查意见书。

## 能做什么

- **逐条风险识别**：按主体与授权、标的与交付验收、价款与支付、知识产权归属、保密、违约与解除、争议解决、合规等维度审阅，风险分为高 / 中 / 低三级。
- **依据匹配**：每条风险对应法律依据，标注台账定位；拿不准的规范写「待核验」，不凭记忆补写条号。
- **修改建议与示范条文**：先给修改思路，再给可落入合同的示范条文，写明适用条件、双方义务与后果。
- **缺失条款提示**：列出合同应当约定而缺失的事项，给出补充方向与谈判优先级建议。
- **来源台账**：法条、司法解释、学理观点逐条登记核验状态；未核验与未找到原文的来源在交付物中如实提示。

## 不适用什么

- 不替代正式法律意见；不针对具体在审交易出具签约决策。
- 不联网检索数据库；法条与案例以官方文本为准，技能不声称已实时核对合同原文以外的材料。
- 不做法律文书成文写作、案例鉴定式分析、法条逐字精读等任务（对应套件内其他技能）。

## 安装

本技能目录独立可拷贝，放入任意 Agent 的技能目录即可使用。

通用位置：

```sh
# 项目内通用技能目录（Codex、Gemini CLI、opencode、dsh 等均可读取）
cp -R skills/eaue-contract .agents/skills/
```

各 Agent 用户级目录：

```sh
# Claude Code
cp -R skills/eaue-contract ~/.claude/skills/

# OpenAI Codex
cp -R skills/eaue-contract ~/.codex/skills/
```

仓库根提供一键安装脚本，可同时装到多个 Agent：

```sh
node scripts/install-skills.mjs --agent all --skills eaue-contract
node scripts/install-skills.mjs --project . --skills eaue-contract --dry-run
```

运行需要 Node.js 22；脚本仅使用 `node:` 内置模块，不联网、不安装第三方依赖。

## 示例对话

**对话一：中立审阅**

> 请审阅这份软件委托开发合同节选，先给总体意见，再逐条列风险和修改建议。

技能读取 `contract.txt`，在 `review.md` 中建档，经 `compile.mjs` 校验后产出 `交付/合同审查意见书.md` 与 `contract.json`。

**对话二：站在甲方立场修改**

> 这份外包合同站在我方（甲方）立场看，知识产权归属和付款节点有没有坑？给出示范条文。

技能按甲方立场识别加重己方义务、削弱己方权利的条款，区分高 / 中 / 低风险，补充归属与里程碑付款的示范条文，并提示缺失条款。

## 工作流与脚本命令

1. **准入校验**：核对合同文本、审阅立场与可选交易背景；缺输入只问一次，仍缺则停止，回复「信息不全」。
2. **建档**：在任务目录写 `review.md`、`contract.txt`、`sources.md`。
3. **起草**：按 `references/format.md` 标记语法写正文，依据用 `[S1@定位]` 标注，摘录逐字取自合同文本。
4. **编译校验**：

```sh
node scripts/compile.mjs <任务目录>
```

校验不通过退出 1 且不落盘；通过后写出 `交付/合同审查意见书.md` 与 `contract.json`。

```sh
node scripts/compile.mjs <任务目录> --check-only   # 只校验不落盘
node scripts/compile.mjs --help                    # 查看用法，退出 0
```

5. **交付闭环**：回复交付物路径、风险分级摘要、核验清单与复习建议。

## 目录结构

| 路径 | 内容 |
|---|---|
| `SKILL.md` | 技能入口：五步闭环、硬门槛与运行环境 |
| `README.md` | 本文件 |
| `agents/openai.yaml` | OpenAI 接口展示信息 |
| `plugin.json` | 插件元数据与接口描述 |
| `package.json` | 包元数据与测试命令 |
| `references/format.md` | `review.md` 标记语法、最小示例与禁止事项 |
| `references/contract-review.md` | 通用审查清单、风险分级标准、示范条文写法 |
| `references/sources.md` | 台账字段、枚举、两轮核验与合同材料要求 |
| `scripts/compile.mjs` | 编译入口：校验、渲染、写出交付物 |
| `scripts/core.mjs` | 解析、校验规则与交付物渲染逻辑 |
| `examples/task/` | 一套可直接编译的教学示例（软件委托开发合同） |
| `tests/` | `node --test` 用例：端到端、硬门槛失败、确定性、归一化 |

## 测试

```sh
npm test
```

测试在临时目录复制示例任务后运行 CLI，不修改 `examples/` 原件，不依赖网络。

## 声明

本技能是学习辅助，不构成法律意见；法条、案号、文献以官方文本为准。教学示例中的当事人、合同名称与金额均已匿名化，不对应任何真实交易。
