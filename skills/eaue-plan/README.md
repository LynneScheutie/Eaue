# Lex Plan 法科生复习教练

录入考试日期与科目章节清单（含难度和自评），按基础轮、强化轮、冲刺轮生成确定性三轮复习排程，每日任务不超过可用分钟，并回填进度、计算完成率与连续打卡天数、给出落后任务顺延建议。

## 能做什么

- 多场考试统一排程：以最早考试日期为终点，其余考试列入倒计时。
- 三轮复习：基础轮首次通读并设 1/3/7 天回访点；强化轮刷题、案例分析、法条背诵；冲刺轮默写与错题回顾。
- 每日容量控制：按难度映射任务时长（25/40/55/70/90 分钟），贪心装填不超过每日上限；考前一天留作机动日。
- 进度追踪：追加完成状态，输出完成率、连续打卡天数、落后任务与建议顺延日期。
- 确定性可复现：日期全部来自计划文件或命令行参数，不读系统时钟；同一输入两次运行产物一致。

## 不适用什么

- 不撰写法律论证、案例分析或法条解读；那是 `lex-case`、`lex-statute`、`lex-read` 等技能的职责。
- 不替用户判断章节重要性或预测考题；排程只依据用户登记的难度、自评与可用时间。
- 不联网检索法条、案例与习题；学习资料来源在 `sources.md` 登记并标注核验状态。
- 不记录课堂笔记、错题原文或题目作答；这些内容由对应技能产出后再排入日程。

## 安装

本技能目录独立可拷贝，复制到任意 Agent 的技能目录即可使用。

- 通用目录：`.agents/skills/eaue-plan/`
- Claude Code：`~/.claude/skills/eaue-plan/`
- OpenAI Codex：`~/.codex/skills/eaue-plan/`
- 其他 Agent（Gemini CLI、opencode、dsh 等）：放入其约定的技能目录即可。

仓库根目录提供一键安装脚本，可把技能装到多个 Agent 的用户级目录：

```sh
node scripts/install-skills.mjs --agent all --skills eaue-plan --dry-run
node scripts/install-skills.mjs --agent claude --skills eaue-plan
```

运行脚本需要 Node.js 22；技能本身不安装第三方依赖。

## 示例对话

**示例一：生成期末复习计划**

> 我民法 1 月 8 号考，商法 1 月 10 号考，民诉 1 月 12 号考。每天晚上能学两个半小时左右。章节和自评我列在 plan.md 里了，帮我排复习计划。

技能读取 `plan.md`，校验考试日期与章节清单，生成三轮排程、周历表与回访点，并提示薄弱章节的优先顺序。

**示例二：回填进度并查看落后任务**

> 今天把商法票据法的真题刷完了，90 分钟，已完成；民诉证明责任只看了一半。

技能把两条记录追加到 `progress.jsonl`，刷新进度追踪表，列出完成率、连续打卡天数与尚未完成章节的顺延建议。

## 工作流与脚本命令

1. **准入校验**：核对考试日期与章节清单；缺输入只问一次，仍缺则停止。
2. **建档**：在任务目录写 `plan.md` 与 `sources.md`，登记考试安排、每日分钟、章节难度与自评。
3. **起草**：逐条录入章节，按学习方法安排任务类型，不手写生成的 JSON。
4. **编译校验**：运行排程脚本，硬门槛不通过则非零退出且不落盘。
5. **交付闭环**：查看复习计划与进度追踪表，学习后回填状态，复盘时修正自评与安排。

```sh
# 生成三轮复习计划（--today 可选，优先于 plan.md 中的 \today）
node scripts/compile.mjs examples/task --today 2026-12-21
node scripts/schedule.mjs examples/task --today 2026-12-21

# 追加一条进度记录
node scripts/progress.mjs examples/task --date 2026-12-22 --topic 票据权利与抗辩 --status done --minutes 90

# 只刷新进度追踪表
node scripts/progress.mjs examples/task --report
```

## 目录

| 路径 | 内容 |
|---|---|
| `SKILL.md` | 技能入口：五步闭环与执行要求 |
| `README.md` | 本文件 |
| `agents/openai.yaml` | OpenAI 接口展示信息 |
| `plugin.json` | 插件元数据 |
| `package.json` | 包元数据与测试命令 |
| `references/format.md` | 标记语法、排程规则、JSON 与记录结构 |
| `references/study-method.md` | 学习方法与三轮设计原则 |
| `references/sources.md` | 来源台账与核验规则 |
| `scripts/schedule.mjs` | 解析计划、生成排程与产物 |
| `scripts/progress.mjs` | 进度追加与追踪表刷新 |
| `scripts/compile.mjs` | 总入口薄封装 |
| `examples/task/` | 三科期末复习完整示例 |
| `tests/` | node --test 用例 |

## 测试

```sh
npm test
```

测试在临时目录复制示例后运行 CLI，不修改示例原件；覆盖排程成功、越界与非法输入退出 1、进度统计、非法记录不落盘、确定性以及域逻辑单测。

## 声明

本技能是学习辅助，不构成法律意见；法条、案号、文献以官方文本为准。示例中的章节、自评与习题安排仅作教学演示，使用前请核对最新教材与考试要求。
