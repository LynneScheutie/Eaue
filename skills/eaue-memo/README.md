# Lex Memo 法律研究备忘录

面向法科生的法律研究备忘录技能：输入委托研究问题与事实材料，提炼争点（Question Presented），撰写简要结论（Brief Answer），按 IRAC 结构逐争点整理规则、涵摄适用、反方意见与回应、本争点结论，并标注法律不确定之处、材料局限与下一步建议。默认客观中立的内部备忘录语气。

## 能做什么

- **争点提炼**：从委托背景与事实中提炼可回答的法律问题，区分事实争议与法律争议。
- **IRAC 备忘录**：逐争点整理规则（Rule）、涵摄适用（Application）、反方意见与我方回应（Counterargument）、本争点结论（Conclusion）。
- **客观结论**：Brief Answer 给出有保留的倾向性判断；规则不明或事实不足时写明存疑及其原因。
- **来源台账**：法条、裁判文书、学理观点逐条登记核验状态；未核验与未找到原文的来源在交付物中如实提示。

## 不适用什么

- 不替代正式法律意见；不针对具体在审案件出具诉讼策略或胜诉预判。
- 不联网检索数据库；检索记录由使用者如实填写，技能不声称已实时核对裁判文书。
- 不做案例鉴定式作业、法律文书起草、普法稿写作等任务（对应套件内其他技能）。

## 安装

本技能目录独立可拷贝，放入任意 Agent 的技能目录即可使用。

通用位置：

```sh
# 项目内通用技能目录（Codex、Gemini CLI、opencode、dsh 等均可读取）
cp -R skills/eaue-memo .agents/skills/
```

各 Agent 用户级目录：

```sh
# Claude Code
cp -R skills/eaue-memo ~/.claude/skills/

# OpenAI Codex
cp -R skills/eaue-memo ~/.codex/skills/
```

仓库根提供一键安装脚本，可同时装到多个 Agent：

```sh
node scripts/install-skills.mjs --agent all --skills eaue-memo
node scripts/install-skills.mjs --project . --skills eaue-memo --dry-run
```

运行需要 Node.js 22；脚本仅使用 `node:` 内置模块，不联网、不安装第三方依赖。

## 示例对话

**对话一：案例研讨备忘录**

> 请就「短视频用户二创剪辑是否构成著作权侵权」写一份内部研究备忘录，先提炼争点和简要结论，再按 IRAC 展开分析。

技能读取 `material.md`，在 `memo.md` 中建档，经 `compile.mjs` 校验后产出 `交付/备忘录.md` 与 `memo.json`。

**对话二：实习汇报材料**

> 这份委托材料里有两个法律问题，请整理成备忘录：规则依据、我方分析、对方可能的主张和回应都写清楚，不确定的地方标出来。

技能按争点分组组织规则、涵摄、反方回应与结论，在局限章节列明材料缺口与未核验观点，在下一步建议中列出补充检索方向。

## 工作流与脚本命令

1. **准入校验**：核对研究问题与事实材料；缺输入只问一次，仍缺则停止，回复「信息不全」。
2. **建档**：在任务目录写 `memo.md`、`sources.md`，原始材料存 `material.md`。
3. **起草**：按 `references/format.md` 标记语法写正文，依据用 `[S1@定位]` 标注。
4. **编译校验**：

```sh
node scripts/compile.mjs <任务目录>
```

校验不通过退出 1，不落盘并清除旧残留；通过后写出 `交付/备忘录.md` 与 `memo.json`。

```sh
node scripts/compile.mjs --help   # 查看用法，退出 0
```

5. **交付闭环**：回复交付物路径、各争点结论摘要、核验清单与复习建议。

## 目录结构

| 路径 | 内容 |
|---|---|
| `SKILL.md` | 技能入口：五步闭环、硬门槛与运行环境 |
| `README.md` | 本文件 |
| `agents/openai.yaml` | OpenAI 接口展示信息 |
| `plugin.json` | 插件元数据与接口描述 |
| `package.json` | 包元数据与测试命令 |
| `references/format.md` | `memo.md` 标记语法、最小示例与禁止事项 |
| `references/memo-method.md` | Memo 与 brief 的区别、IRAC/CRAC、客观语气、权威位阶与反方意见写法 |
| `references/sources.md` | 台账字段、枚举、核验口径与引用规则 |
| `scripts/compile.mjs` | 编译入口：校验、渲染、写出交付物 |
| `scripts/core.mjs` | 解析、校验规则与交付物渲染逻辑 |
| `examples/task/` | 一套可直接编译的教学示例（短视频二创侵权责任） |
| `tests/` | `node --test` 用例：端到端、硬门槛失败、确定性、域逻辑 |

## 测试

```sh
npm test
```

测试在临时目录复制示例任务后运行 CLI，不修改 `examples/` 原件，不依赖网络。

## 声明

本技能是学习辅助，不构成法律意见；法条、案号、文献以官方文本为准。教学示例中的当事人、平台、案号与金额均已匿名化，不对应任何真实在审案件。
