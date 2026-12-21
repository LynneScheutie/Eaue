# Lex Drill 刷题与错题复盘

为法科生设计的刷题与错题复盘技能：题目与作答入账后逐项解析、归类错因、配变式题，导出 Anki 兼容卡片，并按间隔重复规则排程复习。技能目录独立可拷贝，可安装到通用 `.agents/skills/`、Claude Code、Codex 等任意 Agent 环境。

## 能做什么

- 收录单选、多选、判断、主观题，记录用户作答与参考答案。
- 自动判分（主观题与未作答题目标记为首次练习/待自评），按固定枚举归类错因。
- 生成错题本：按错因分组、逐题解析、易错点与变式题提示。
- 生成 Anki 兼容 `卡片.tsv`，按到期日排序；调度器跟踪 ease、间隔与下次到期日。
- 输出复习统计：总量、已复习、今日到期、积压、评级分布、平均 ease 与间隔。

## 不适用什么

- 不代写论文、不起草法律文书；写作类任务衔接 `eaue` 技能。
- 不实时检索法条数据库；依据核验以任务目录 `sources.md` 台账为准，不得编造案号、条文与文献。
- 不替代教师讲评；复杂争点与争议学说应回到教材、判例与权威文献核对。

## 安装

技能本体是独立目录，复制到对应 Agent 的技能目录即可使用。运行脚本需要 Node.js 22，无第三方依赖。

通用项目级目录：

```sh
mkdir -p .agents/skills
cp -R skills/eaue-drill .agents/skills/
```

Claude Code 用户级目录：

```sh
mkdir -p ~/.claude/skills
cp -R skills/eaue-drill ~/.claude/skills/
```

Codex 用户级目录：

```sh
mkdir -p ~/.codex/skills
cp -R skills/eaue-drill ~/.codex/skills/
```

仓库根提供一键安装脚本，可装到多个 Agent（查看支持的目标与预演）：

```sh
node scripts/install-skills.mjs --agent all --skills eaue-drill --dry-run
```

## 示例对话

> 帮我把这四道商标法和民法题复盘一下：两道单选、一道多选、一道判断，这是我的答案，整理成错题本和复习卡片。

技能按准入校验核对题目与作答，写入 `questions.md` 与 `sources.md`，编译生成错题本与卡片，再按间隔重复规则排程。

> 今天该复习哪些卡片？把到期和积压的列出来。

调度器读取 `review-state.json`，按 `--date` 列出今日到期与积压条目；复习后用 `--grade` 评级更新排程。

## 工作流与脚本命令

1. 准入校验：核对题干、选项、参考答案与用户作答；缺项只问一次。
2. 建档：在任务目录写 `questions.md`、`sources.md`（可选 `request.md`）。
3. 起草：按 `references/format.md` 命令语法书写，依据用 `[S1@定位]` 标记。
4. 编译校验：

```sh
node scripts/compile.mjs <任务目录> [--date YYYY-MM-DD]
```

5. 调度与导出：

```sh
# 列出今日到期与积压
node scripts/drill.mjs <任务目录> --date YYYY-MM-DD

# 评级更新排程（again / hard / good / easy）
node scripts/drill.mjs <任务目录> --date YYYY-MM-DD --grade QID:good

# 复习统计
node scripts/drill.mjs <任务目录> --date YYYY-MM-DD --stats

# 导出 Anki 卡片
node scripts/export-cards.mjs <任务目录> [--date YYYY-MM-DD]
```

## 目录结构

| 路径 | 内容 |
|---|---|
| `SKILL.md` | 技能入口：五步闭环、校验口径与脚本命令 |
| `README.md` | 本文件：简介、安装、用法与目录 |
| `agents/openai.yaml` | OpenAI 界面元数据 |
| `plugin.json` | 插件清单与界面扩展 |
| `references/format.md` | 题目命令语法、答案口径、卡片 TSV 格式 |
| `references/review-method.md` | 主动回忆、间隔重复调度公式、错因分类、变式题设计 |
| `references/sources.md` | 来源台账字段与核验规则 |
| `scripts/compile.mjs` | 解析、硬门槛校验、错题本与卡片生成 |
| `scripts/drill.mjs` | 到期列表、评级排程、复习统计 |
| `scripts/export-cards.mjs` | 读取状态导出 Anki 兼容卡片 |
| `examples/task/` | 商标法、民法、民诉法教学示例，可直接编译 |
| `tests/` | `node --test` 用例 |

## 测试

```sh
npm test
```

测试在临时副本中运行，不修改 `examples/task/` 原件；覆盖端到端编译、各类硬门槛失败且不落盘、两次运行产物一致，以及调度器固定日期序列。

## 声明

本技能是学习辅助，不构成法律意见；法条、案号、文献以官方文本为准。示例中的法律文件名称与条文以台账核验状态为准，未核验条目使用前须回到原文核对。
