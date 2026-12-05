# 阶段入口

按下表定位当前编号的规则。表格用于查阅，执行以编号先后为准。研究文件、原文、证据表和稿件留在任务目录。

| 阶段 | 步骤 | 按需读取 |
|---|---|---|
| 选题与提纲 | 1–4 | [plan.md](plan.md) |
| 检索与核验 | 5、7、12 | [sources.md](sources.md) |
| 分章和合稿 | 6–8 | [draft.md](draft.md)、[paper.tex](paper-tex.md)、[台账](ledger.md) |
| 润色、论证审查及抽样 | 9–19 | [revise.md](revise.md) |
| PPT、HTML 与交付 | 20–22 | [delivery.md](delivery.md) |

新稿依次执行 1–22 步。第 5 步检索候选，第 6 步确定各章任务与待证命题，第 7 步逐项核验证据，通过后第 8 步完成正文与合稿。第 12 步补查证据后再进入抽样润色。已有文章从第 13 步开始，按顺序完成两轮 13–19，再执行 20–22。导入时保留原段落及引用，最终版仍须执行三轮核验。

当前步骤内，按主题、证据条目或章节拆分互不依赖的检索、核验、起草和审校。有依赖的工作等前置结果确认后再开始。各子任务只读共同输入，结果直接回传，或各自写入任务目录内的独立文件，禁止并发写入同一共享文件。

主 agent 汇总结果，统一分配或核对正式编号。完成当前步骤后，由主 agent 检查要求的产物并写入检查点。`stage` 填下一步所属阶段，`next` 写明下一步编号及动作，`files` 列出已落盘的产物。换会话先用 `resume` 读取检查点并核对文件；旧检查点缺编号时，从现有产物判断第一项未完成的步骤。材料有缺口时留在当前步骤补齐，并用 `issues` 记录；补查或返工后重新核对受影响的产物。用户未选 PPT 或 HTML 时，记录对应步骤不适用，再按顺序进入交付。例行步骤通过后直接继续。交付前，主 agent 通读最终稿，检查论证衔接、术语、引注编号和结论。

```sh
node scripts/stage.mjs init 项目父目录 request.json
node scripts/stage.mjs resume 任务目录
node scripts/stage.mjs checkpoint 任务目录 阶段 checkpoint-next.json
node scripts/compile.mjs 任务目录
```

`compile` 把 `paper.tex`、`sources.md`、`audit.md`、`brief.json` 编译成 `research.json`，供抽样、导出和版面核验使用。正文和台账是唯一手写来源；编译报错时改文本，不要改 `research.json`。

request.json 含 `topic`、`words`（正整数）、`mode`（new 或 existing）。init 返回独立任务目录。后续命令中的稿件、摘要、证据记录、抽样计划和检查点路径均相对于该任务目录。任务文件只从该目录读取。保留阶段文件，交付后按用户需求归档。

checkpoint-next.json 只含 `next`（下一步）、可选 `files`（任务内的文件路径）和 `issues`（尚未解决的问题），记录决策摘要与定位，避免摘抄正文或搜索结果。阶段名为 plan、sources、draft、revise、delivery。续接时读当前阶段文件和所需记录。

以 Eaue 的阶段规则执行。按需查阅 `upstream/` 原版资料，版本见根目录的 `third-party.json`。
