# Lex Comment 判例评释

面向法科生的判例评释写作技能：把真实裁判文书文本或核心节选整理成结构完整的评释文章——提炼裁判要旨，评析裁判逻辑，梳理学理争议与不同学说，对照比较法与类案，最后给出结论与启示；引注身份与定位经台账和核验记录双重校验后交付。

## 能做什么

- **裁判要旨提炼**：从文书节选归纳法院实际裁判的争点、规则与结论，不虚构裁判理由。
- **裁判逻辑评析**：按事实与程序、要旨与争点、逻辑评析三层展开，标注论点依据，区分法院认定与评释者评价。
- **学理争议梳理**：在学理争议章列不同学说及其理由，标注各自出处；直引须回到已核验原文。
- **比较法与类案对照**：整理可比照的法域规则、同类案例与体系关联，说明相似点与区别点。
- **引注核验**：法条、裁判文书、专著、论文逐条登记台账与两轮核验记录；未核验与未找到原文的来源在交付物中如实提示。

## 不适用什么

- 不替代正式法律意见；不针对具体在审案件出具诉讼策略。
- 不联网检索数据库；检索记录由使用者如实填写，技能不声称已实时核对裁判文书。
- 不做鉴定式案例研习、法条逐字精读、模拟法庭提纲、论文全文写作等任务（对应套件内其他技能）。

## 安装

本技能目录独立可拷贝，放入任意 Agent 的技能目录即可使用。

通用位置：

```sh
# 项目内通用技能目录（Codex、Gemini CLI、opencode、dsh 等均可读取）
cp -R skills/eaue-comment .agents/skills/
```

各 Agent 用户级目录：

```sh
# Claude Code
cp -R skills/eaue-comment ~/.claude/skills/

# OpenAI Codex
cp -R skills/eaue-comment ~/.codex/skills/
```

仓库根提供一键安装脚本，可同时装到多个 Agent：

```sh
node scripts/install-skills.mjs --agent all --skills eaue-comment
node scripts/install-skills.mjs --project . --skills eaue-comment --dry-run
```

运行需要 Node.js 22；脚本仅使用 `node:` 内置模块，不联网、不安装第三方依赖。

## 示例对话

**对话一：裁判要旨与逻辑评析**

> 请评释这份合同纠纷判决书节选，先提炼裁判要旨和争点，再评析法院的裁判逻辑。

技能读取 `material.md`，在 `comment.tex` 中建档，经 `compile.mjs` 校验后产出 `交付/判例评释.md` 与 `comment.json`。

**对话二：学理争议与比较法**

> 围绕这份判决的违约损害赔偿问题，梳理学说分歧，对照比较法规则和类案，写成一篇评释。

技能在学理争议章列不同学说及出处，在比较法与类案章整理可比规则与案例，直引内容限定为已核验来源。

## 工作流与脚本命令

1. **准入校验**：核对裁判文本与评释争点；缺输入只问一次，仍缺则停止。
2. **建档**：在任务目录写 `comment.tex`、`sources.md`、`audit.md`，原始材料存 `material.md`。
3. **起草**：按 `references/format.md` 标记语法写六章正文，依据用 `[S1@定位]` 标注。
4. **编译校验**：

```sh
node scripts/compile.mjs <任务目录>
```

校验不通过退出 1 且不落盘；通过后写出 `交付/判例评释.md` 与 `comment.json`。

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
| `references/format.md` | `comment.tex` 标记语法、最小示例与禁止事项 |
| `references/citation.md` | 法学引注要素：专著、论文、裁判文书、法条、网络资源与案号写法 |
| `references/structure.md` | 判例评释写法、六章要点与常见问题 |
| `references/sources.md` | 台账字段、枚举、两轮核验与 audit.md 记录规则 |
| `scripts/compile.mjs` | 编译入口：校验、渲染、写出交付物 |
| `scripts/core.mjs` | 解析、校验规则与交付物渲染逻辑 |
| `examples/task/` | 一套可直接编译的教学示例（合同违约损害赔偿） |
| `tests/` | `node --test` 用例：端到端、硬门槛失败、确定性、域逻辑 |

## 测试

```sh
npm test
```

测试在临时目录复制示例任务后运行 CLI，不修改 `examples/` 原件，不依赖网络。

## 声明

本技能是学习辅助，不构成法律意见；法条、案号、文献以官方文本为准。教学示例中的当事人、案号与金额均已匿名化，不对应任何真实在审案件。
