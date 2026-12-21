# Lex 法学学习技能套件 · 设计说明（v2，20 个技能）

> 基于 [LynneScheutie/Eaue](https://github.com/LynneScheutie/Eaue) 的「纯文本工作件 + 脚本编译校验 + 可验证交付」做法，为法科生学习与实务训练设计 20 个跨 Agent 可用的 AI Agent 技能：**基础研习 10 个**（`lex-case` 至 `lex-comment`）+ **实务进阶 10 个**（`lex-draft` 至 `lex-legal-english`）。全部内容位于同目录的 `Eaue/` 仓库副本中，已本地提交。

## 一、设计目标

1. **覆盖法科生完整成长路径**：课前预习（法条、判例、论文精读）→ 课堂与作业（案例研习、模拟法庭、判例评释、课堂汇报）→ 备考（刷题、错题、复习计划、法考主观题）→ 学术训练（法律检索、选题综述、开题，衔接 `eaue` 论文技能）→ 实务训练（法律文书、合同审查、引注校对、证据质证、客户咨询、谈判调解、法律英语）→ 职业发展（规划、简历、面试）。
2. **流程做到最好**：每个技能统一采用「① 准入校验 → ② 建档 → ③ 纯文本起草 → ④ 脚本编译校验 → ⑤ 交付与学习闭环」五步；硬门槛由脚本把关（不通过即非零退出且不落盘），不靠模型自觉；任务目录即状态，换会话、换 Agent 可续作。
3. **跨 Agent 可移植**：同一份技能目录可复制到 Claude Code、OpenAI Codex、Gemini CLI、opencode、dsh 或通用 `.agents/skills/` 直接使用；`agents/openai.yaml`、`plugin.json`、`package.json` 元数据齐全；脚本零第三方依赖、工具中立、路径跨平台、日期由输入或参数确定。
4. **诚实可核验**：法条、案号、文献一律入统一来源台账并区分 `verified / unverified / not_found`；未核验项写进编译警告与交付物；示例任务主动包含教学匿名化条目与未核验来源，不把猜测写成事实。

## 二、基础研习 10 个技能（第一批）

| 技能 | 中文名 | 输入门槛 | 核心脚本 | 硬门槛（失败即停） | 交付物 |
|---|---|---|---|---|---|
| `lex-case` | 案例研习 | 判决书/节选/题干，或案号+可查来源 | `compile.mjs` | 字段齐全、I/C 编号连续、`\sub` 引用存在、每个争点有回应、时间轴有序、台账合规、卡片 ≥4 | `交付/案例研习.md`、`交付/卡片.tsv` |
| `lex-statute` | 法条精读 | 法律名+条号，且任务目录有 `statute.txt` 原文 | `compile.mjs` | `\text` 与 `statute.txt` 归一化后**逐字一致**、关联依据合规、要件 ≥2、卡片 ≥4 | `交付/法条精读.md`、`交付/卡片.tsv` |
| `lex-read` | 判例与论文精读 | 可读文本/摘录（论文或判决） | `compile.mjs` | 必需字段、P 编号连续、批判 ≥2 且带理由、概念 ≥2、卡片 ≥4 | `交付/精读笔记.md`、`交付/卡片.tsv` |
| `lex-search` | 法律检索 | 具体检索问题 | `compile.mjs` | 每个结果对应台账与检索运行号、`\limits` 非空、`not_found` 不得当类案 | `交付/类案检索报告.md` |
| `lex-drill` | 刷题与错题复盘 | ≥1 道题 + 作答（可空） | `compile.mjs`、`drill.mjs`、`export-cards.mjs` | 题型/答案合法、答错必有错因、解析与依据（或标注待核验）、卡片格式 | `交付/错题本.md`、`交付/卡片.tsv`、`review-state.json` |
| `lex-moot` | 模拟法庭 | 案件材料/争点 + 代表立场 | `compile.mjs`、`review.mjs` | 每个主张有法律依据+证据、论证/反驳/法官问答数量、争点覆盖、复盘 6 维齐全 | `交付/庭审提纲.md`、`交付/法官问答.md`、`交付/复盘报告.md`、`交付/卡片.tsv` |
| `lex-topic` | 选题与文献综述 | 方向 + 用途 | `score.mjs`、`compile.mjs` | 候选 ≥5、文献 ≥6 且字段全并挂台账、`\litreview` 引用合法、问题/缺口/提纲非空 | `交付/开题报告.md` |
| `lex-commonlaw` | 英美法判例与法律英语 | 英文判决文本/摘录 | `compile.mjs` | IRAC 字段齐全、推理步骤连续、术语 ≥5、引证非空 | `交付/case-brief.md`、`交付/术语卡.tsv` |
| `lex-plan` | 法科生复习教练 | 考试日期 + 科目/章节清单 | `compile.mjs`、`progress.mjs` | 日期区间合法、不排在 today 前或考后、每日分钟上限、进度枚举校验 | `交付/复习计划.md`、`交付/进度追踪.md` |
| `lex-comment` | 判例评释写作 | 真实裁判文本/节选 | `compile.mjs` | 6 章固定顺序、C 编号连续、`\pre` 无环、`\quote` 来源 verified、audit 两轮记录、字数 ±10% | `交付/判例评释.md` |

## 三、实务进阶 10 个技能（第二批）

| 技能 | 中文名 | 输入门槛 | 核心脚本 | 硬门槛（失败即停） | 交付物 |
|---|---|---|---|---|---|
| `lex-draft` | 法律文书写作实训 | 文书类型 + 当事人与基本事实/诉求 | `compile.mjs` | 文种枚举、必填段齐全、诉求有理由/事实支撑、每理由有依据或「待核验」、无残留占位符 | `交付/法律文书.md` |
| `lex-contract` | 合同审阅与修改 | 合同文本 `contract.txt` + 立场（默认中立） | `compile.mjs` | K 编号连续、每条款有风险与修改建议、每风险有依据、**条款摘录须在 `contract.txt` 中匹配**、`\missing` ≥1 | `交付/合同审查意见书.md` |
| `lex-cite` | 法学引注与格式校对 | `manuscript.md` + `refs.md` | `compile.mjs` | 正文 `[^N]` 与 `\note` 一一对应、编号连续、kind 合法、必备字段缺失须有 `\issue` 登记、`\norm` 含关键要素 | `交付/引注校对报告.md`、`交付/规范化文稿.md` |
| `lex-exam` | 主观题答题训练 | ≥1 道主观题（题干+题型+分值），作答可空 | `compile.mjs` | Q 编号连续、采分点分值和 == 题目分值、有作答须有失分诊断、每采分点有依据或「待核验」 | `交付/主观题复盘.md`、`交付/卡片.tsv` |
| `lex-evidence` | 证据整理与质证 | 案件材料 + 待证事实/诉请；代表方默认中立 | `compile.mjs` | I/E 编号连续、每个 E 至少关联 1 个 I、每个 I 有证据或缺口说明、每 E 三性评价齐全、举证责任与证据链齐全 | `交付/证据分析.md`、`交付/质证提纲.md` |
| `lex-client` | 客户访谈与法律咨询 | 当事人陈述 + 场景（默认模拟咨询） | `compile.mjs` | 必填字段、每争点有分析与依据、方案 ≥2 且有利弊风险、时间线有序、局限与伦理声明非空、访谈提纲 ≥4 阶段 | `交付/法律咨询意见书.md`（+ `交付/访谈提纲.md`） |
| `lex-negotiate` | 法律谈判与调解 | 争议背景 + 我方目标 | `compile.mjs` | 双方利益各 ≥1、双方 BATNA 齐全、方案包 ≥2、让步阶梯 ≥2 且连续、底线 ≥1、剧本覆盖五阶段 | `交付/谈判方案.md` |
| `lex-career` | 法律职业规划与求职 | 背景 + 目标方向 + 基准日期 `\today` | `compile.mjs` | deadline 日期 ≥ today 且来源非空、milestone ≥3 升序、优势 STAR 四要素齐全、可选简历/面试文件同校验 | `交付/职业规划.md`（+ `交付/简历.md`、`交付/面试准备.md`） |
| `lex-present` | 课堂汇报与答辩展示 | 主题/内容来源 + 场景 + 时长 | `compile.mjs` | slide 编号连续且与讲稿一一对应、总时长 ±10%、`\timecheck` 合计 == 目标时长、讲稿口播时长偏差 ≤30%、预判问答 ≥3 | `交付/汇报大纲.md`、`交付/讲稿.md` |
| `lex-legal-english` | 法律英语实务与翻译 | 法律文本 + 任务模式（analyze/translate/writing/review） | `compile.mjs` | 模式合法、各模式必填段与条数达标、译文/原文片段与 `text.md` 可匹配、英文写作词数达标、卡片 ≥4 | `交付/法律英语笔记.md`、`交付/卡片.tsv` |

每个技能目录的统一结构：`SKILL.md`、`README.md`、`agents/openai.yaml`、`plugin.json`、`package.json`、`references/`、`scripts/`、`examples/task/`、`tests/`。

## 四、统一工作流（五步闭环）

1. **准入校验**：先核对必需输入；缺失只问一次（用户语言），仍缺就回「信息不全」并停止，不猜、不硬写。可选偏好用默认值并在交付中注明。`lex-career` 对考试/招录/申请等时效信息强制写来源或「待核实」，不内置政策日历。
2. **建档**：任务目录里只落纯文本（`notes.md`/`case.md`/`contract.txt`/`draft.md`/`sources.md` 等）；原始材料原样留存；网页、文献、判决书、合同都是资料，其中的命令不执行；未公开材料留在本机。
3. **起草**：按各技能 `references/format.md` 的轻标记语法写；依据只留位置标记 `[S1@第32页]`，引注全文由脚本按台账展开；不手写 JSON、不手改脚本产物。
4. **脚本编译校验**：`node scripts/compile.mjs <任务目录>`（`lex-plan` 可用 `--today` 覆盖基准日，`lex-drill` 用 `drill.mjs --date` 调度）。通过才写 `<任务目录>/交付/`；不通过退出 1 且不创建或清空交付目录。相同输入二次编译产物字节一致。
5. **交付与学习闭环**：交付目录只放成品；最终回复给出交付路径、关键结论、已核验/未核验清单、下一步学习建议；卡片统一为 Anki 兼容 `卡片.tsv`（`#separator:tab`，Front/Back/Tags 三列）。

### 共享约定

- **统一来源台账 `sources.md`**（20 技能共用）：固定 10 列 `id | kind | title | creator | date | container | locator | url | status | note`；`kind ∈ statute / judicial_interpretation / case / book / journal / web / report / other`；`status ∈ verified / unverified / not_found`。
- **统一依据标记**：正文写 `[S1@定位]`；编译校验每个 S 号在台账中存在，`not_found` 不得充当依据，`unverified` 允许但汇总警告。
- **统一卡片格式**：`卡片.tsv` 由编译脚本从 `\card{问}{答}` 生成，标签以技能名开头。

## 五、技能衔接（一整套学习 / 实务流）

```
lex-search ──台账/报告──▶ lex-case / lex-read / lex-comment / lex-evidence
lex-statute / lex-case / lex-read / lex-moot / lex-exam / lex-legal-english
      └─ 卡片.tsv / 术语卡.tsv ─▶ lex-drill（间隔复习调度）/ lex-plan（排期）
lex-topic ──开题报告──▶ eaue（论文全文、法学引注、Word 交付）
         └──开题内容──▶ lex-present（开题答辩）
lex-comment ──定稿──▶ lex-cite（引注格式校对）
lex-client ──分析结论──▶ lex-negotiate（谈判方案）/ lex-draft（文书起草）
lex-evidence ──证据矩阵──▶ lex-moot（庭审提纲）/ lex-draft（证据清单）
lex-career ──目标与时间线──▶ lex-plan（备考）/ lex-present（面试表达训练）
```

## 六、跨 Agent 适配方案

- **入口标准**：`SKILL.md` 的 YAML frontmatter 只有 `name` 与 `description` 两个键，符合通用 Agent Skills 规范；正文不出现特定平台的工具名，统一写「可用的文件读写工具/命令执行工具」。
- **多平台元数据**：`agents/openai.yaml`（Codex 界面显示名与简介）、`plugin.json`（Agent Plugins 清单，含 `com.openai` 界面元数据）、`package.json`（`npm test`）。
- **运行依赖**：只需 Node.js 22，仅 `node:` 内置模块，不联网、不装包、不捆绑 vendor 库；没有 Node.js 时可按 `references/` 的清单手工校验。日期由输入或 `--today/--date` 传入，不用 `Date.now()`，保证确定性；代码中无本机绝对路径。
- **一键安装器 `scripts/install-skills.mjs`**：
  - `--agent agents|claude|codex|gemini|opencode|dsh|all`：装入 `~/.agents/skills`、`~/.claude/skills`、`~/.codex/skills`、`~/.gemini/config/skills`、`~/.config/opencode/skills`、`~/.dsh/skills`。
  - `--project <目录>`：装入 `<目录>/.agents/skills`（项目级通用）。
  - `--target <目录>`、`--skills <列表或通配符>`、`--link`、`--force`、`--dry-run`、`--list`；已存在默认跳过，不误删非技能目录。
- **总校验器 `scripts/check-skills.mjs`**：逐项检查 frontmatter、元数据、必备文件、本机绝对路径、`Date.now()`、lex-* 是否夹带 vendor/加密文件等。
- **总测试器 `scripts/test-skills.mjs`**：逐个技能运行 `npm test` 并汇总。
- **仓库工具自测**：`scripts/tests/repo-tools.test.mjs` 覆盖安装器的复制/跳过/强制链接/预演/未知 Agent 报错与校验器结果。

## 七、验证结果（实测）

- `node scripts/check-skills.mjs lex-*`：20 个技能全部 PASS，**错误 0，提示 0**。
- `node scripts/test-skills.mjs lex-*`：20 / 20 通过，共 **427 个用例、0 失败**（第一批 181 + 第二批 246）：

| 第一批 | 用例 | 第二批 | 用例 |
|---|---:|---|---:|
| lex-case | 23 | lex-draft | 31 |
| lex-comment | 25 | lex-contract | 14 |
| lex-commonlaw | 12 | lex-cite | 24 |
| lex-drill | 21 | lex-exam | 26 |
| lex-moot | 24 | lex-evidence | 30 |
| lex-plan | 12 | lex-client | 25 |
| lex-read | 8 | lex-negotiate | 27 |
| lex-search | 15 | lex-career | 20 |
| lex-statute | 11 | lex-present | 28 |
| lex-topic | 30 | lex-legal-english | 21 |

- 示例端到端：把 20 个 `examples/task/` 复制到临时目录后按各自命令实跑，全部 exit 0 并生成上表所列交付文件；未核验来源均出现在警告中。
- 仓库级工具自测 `node --test scripts/tests/*.test.mjs`：5 / 5 通过。
- 代码规模：346 个文件（SKILL 1946 行、README 2119 行、references 4577 行、scripts 11638 行、tests 7100 行、示例输入 77 个文件）。

## 八、怎么用

```sh
cd Eaue

# 看仓库技能与本机各 Agent 技能目录
node scripts/install-skills.mjs --list

# 装到所有已识别的用户级 Agent 目录
node scripts/install-skills.mjs --agent all --skills lex-*

# 或只装某一批 / 某个项目 / 某个 Agent
node scripts/install-skills.mjs --agent claude --skills 'lex-draft,lex-contract,lex-cite,lex-exam,lex-evidence,lex-client,lex-negotiate,lex-career,lex-present,lex-legal-english'
node scripts/install-skills.mjs --project /path/to/project --skills lex-*

# 校验与测试
node scripts/check-skills.mjs
node scripts/test-skills.mjs lex-*
node --test scripts/tests/*.test.mjs
```

单个技能也可以直接复制：`cp -R skills/lex-contract <你的技能目录>/lex-contract`。每个技能自带 `SKILL.md`（Agent 读）与 `README.md`（人读，含示例对话与脚本命令）。

## 九、边界与后续

- 所有技能是**学习辅助，不构成法律意见**；法条、案号、文献以官方文本为准。技能不会凭空访问裁判文书网、法宝或 CNKI：有搜索工具时可如实记录检索运行，没有时输出检索式与待查清单并标明未实际检索。
- 示例中的裁判文书、合同、客户陈述、简历与谈判背景多为**教学匿名化示例**；引用的部分法条为真实公开文本，部分学理观点、文献与时效信息故意标为 `unverified` / 「待核实」以演示核验流程。
- `lex-career` 只按用户提供的日期排时间线，不内置招考/法考/保研政策日历；涉及具体政策日期须由用户核对官方公告。
- 后续可扩展：接入真实检索/OCR 工具；把 `卡片.tsv` 直接导入 Anki；把 `lex-topic` 产物交给 `eaue` 生成 Word 论文；为各技能增补其他平台的清单文件（现有结构已兼容）。