# Lex Statute 法条精读

面向法科生（本科、法考、保研、竞赛）的法条精读技能：给定法律名称与条文原文，先逐字核验条文与官方文本一致，再按法教义学方法拆解构成要件、法律效果、竞合关系、举证责任与程序要点，梳理体系位置、沿革、关联条文、司法解释与指导案例、学说争议、易错点和迷你案例演练，最后输出结构化精读笔记与 Anki 兼容学习卡片。

## 能做什么

- 逐字比对 `\text{}` 与 `statute.txt` 条文原文（归一化后一致），防止凭记忆默写条文。
- 拆解法定构成要件、含义与认定要点，区分法律明文、司法解释与学理观点。
- 整理法律效果、举证责任分配、程序路径与相邻条文体系关联。
- 汇总学说与实务争议、易错点，配迷你案例演练和自测卡片。
- 产出 `交付/法条精读.md`、`交付/卡片.tsv`（三列 Anki 兼容），任务目录另存 `statute.json` 供复核衔接。

## 不适用什么

- 不做实时法律检索；不替代官方数据库核对法条、案号与文献。
- 不代写论文、案例鉴定式作业或法律意见书；案例研习请衔接 `lex-case`，刷题复盘请衔接 `lex-drill`。
- 不把未核验的学说、判例当作定论；拿不到原文的内容标 `unverified`，正式引用前必须核对。
- 本技能是学习辅助，不构成法律意见；法条、案号、文献以官方文本为准。

## 安装

技能目录独立可拷贝，复制到对应 Agent 的技能目录即可使用。

通用 `.agents/skills/`：

```sh
cp -R skills/eaue-statute .agents/skills/
```

Claude Code：

```sh
cp -R skills/eaue-statute ~/.claude/skills/
```

OpenAI Codex：

```sh
cp -R skills/eaue-statute ~/.codex/skills/
```

仓库根目录提供 `scripts/install-skills.mjs`，可一键安装到多个 Agent（查看支持列表与用法：`node scripts/install-skills.mjs --list`）。运行脚本需要 Node.js ≥ 22，无第三方依赖。

## 示例对话

- 「精读《商标法》第五十七条，原文我贴在下面，帮我拆要件、整理易错点和卡片。」
- 「复习民法典第五百七十七条，按构成要件、法律效果、举证责任做一份法条笔记。」

## 工作流与脚本命令

五步闭环：①准入校验 → ②建档 → ③起草 → ④脚本编译校验 → ⑤交付与学习闭环。

1. 在任务目录放入 `statute.txt`（条文原文，首行可写 `法律名|版本|来源URL`）。
2. 按 `references/format.md` 起草 `notes.md`，按 `references/sources.md` 登记 `sources.md` 台账。
3. 运行编译校验：

```sh
node scripts/compile.mjs 任务目录
```

校验通过后生成 `交付/法条精读.md`、`交付/卡片.tsv`，并在任务目录写出 `statute.json`。校验不通过退出 1 且不写交付文件；用法或路径错误退出 2。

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
| `references/format.md` | 纯文本标记语法、字段示例与归一化口径 |
| `references/doctrine.md` | 法教义学拆解方法：要件、效果、竞合、举证、解释 |
| `references/sources.md` | 来源优先级、台账格式与核验状态规则 |
| `scripts/compile.mjs` | 解析、校验、编译与交付产出 |
| `examples/task/` | 一套可直接编译跑通的示例任务（商标法第五十七条） |
| `tests/` | `node --test` 用例：端到端、归一化、硬门槛、确定性与退出码 |

## 测试

```sh
npm test
```

测试复制 `examples/task` 到临时目录后运行，不修改示例原件；覆盖示例端到端成功、逐字不一致报错、要件/卡片数量门槛、悬空与 `not_found` 依据、两次编译字节一致、CLI 退出码，以及归一化函数单测。

## 声明

本技能是学习辅助，不构成法律意见；法条、案号、文献以官方文本为准。
