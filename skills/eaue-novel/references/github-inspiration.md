# 开源项目借鉴记录

检索时间为 2026-12-13。这里只吸收公开项目展示的工作方法，未复制其代码、提示词原文、界面或项目文本。实际使用时仍以 Eaue 的风格指纹和用户指令为准。

## 采用的做法

### [PenglongHuang/chinese-novelist-skill](https://github.com/PenglongHuang/chinese-novelist-skill)

项目把长篇写作拆成初始化、递进问答、规划、逐章写作和校验修复，并把“文风基准”、人物档案、章节状态和未解悬念作为持续材料。它还明确区分章节衔接、字数检查和润色。

Eaue 采用其中三点：先建立风格指纹再起稿；续写时保留人物处境、事件后果和未解问题；把结构、声音、节奏分成不同审读遍次。Eaue 不采用它的三层问答或自动并行创作作为硬性流程，因为短篇和梦境小说经常需要直接进入场景。

### [f5alcon/The-Novelists-Atelier](https://github.com/f5alcon/The-Novelists-Atelier)

项目把 Style DNA 拆成句法节奏、词汇层级、对话、叙事距离、场景与概述比例、情绪表达和个人习惯，并提供句子节奏、词语精度、对白自然度、段落留白和风格漂移检查。

Eaue 采用这种“先描述声音，再检查偏移”的思路，形成 `style-dna.md` 和三遍精修法。句长、段落长短和比喻密度只作为观察指标，不设跨题材的机械阈值。

### [iLearn-Lab/NovelClaw](https://github.com/iLearn-Lab/NovelClaw)

项目把长篇写作做成可检查的工作区，持续显示故事板、人物、世界、稿件和可编辑记忆库，强调章节输出、运行过程和复查结果可追踪。

Eaue 采用它的最小版本：长篇续写时维护人物当前状态、时间线、物件与意象、未解问题和上一章后果。它们是正文外的工作材料，不自动写入小说正文。

### [nonever2109/novel_writer_agent](https://github.com/nonever2109/novel_writer_agent)

项目以章节为单位生成、修订、连续性检查、体验评估和记忆更新，特别强调伏笔、主线、支线、悬念线和版本对比。

Eaue 借鉴“每章完成后留下状态摘要”的做法。摘要只记录发生了什么、谁改变了什么、哪些线索仍悬置，不代替文学性判断，也不要求每篇短篇都建立复杂数据库。

## 有意不采用的方向

- [BlinkDL/AI-Writer](https://github.com/BlinkDL/AI-Writer) 主要展示中文字符级模型和训练方法，对本技能所需的风格提纯与编辑流程帮助有限。
- [writerslogic/scrivener-mcp](https://github.com/writerslogic/scrivener-mcp) 重点是 Scrivener 项目管理和 MCP 连接，适合文稿工具链，不改变 Eaue 的语言规则。

## 合并后的原则

风格先由样本提炼，写作时只加载与当前任务有关的档位和状态。长篇需要记忆和章节检查，短篇只保留必要的状态。任何外部项目的流程都不能覆盖用户指定的题材、视角、语气、篇幅或结尾。
