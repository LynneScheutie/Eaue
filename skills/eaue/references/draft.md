# 分章与合稿 · 第 6–8 步

写 `paper.tex`，不写 `research.json`。格式见 [paper.tex 格式](paper-tex.md)，来源与核验写 [台账](ledger.md)。

```sh
node scripts/stage.mjs brief 任务目录 brief.json 章号
node scripts/stage.mjs evidence 任务目录 sources.json audit.json 章号
```

章号从 0 开始。视图每页默认最多 8 条、6,000 个 UTF-16 代码单元。用 `--limit 数字` 缩小批次。单条确实超限时可显式提高 `--max-chars`。`evidence` 返回 nextOffset 时传 `--offset 数字` 继续。其他章节的材料通过已确认的命题和出处编号关联。跨章使用证据时，为新章的具体命题登记对应的第三轮核对记录。

正文区分事实、直接引文和推断。推断注明前提和适用范围，无法核实的事实不填入稿件。各章依据已核证据起草，独立章节可并行起草、分章审校，各写任务目录内的独立章文件。有跨章依赖时，等前置章节或相关结论确认后再继续。

合稿时把各章段落并入同一个 `paper.tex`，保留 `brief.sections` 的顺序和数量，结语或结论只能位于最后一项，禁止在结语后追加章节。正文里不写 C 号、S 号，由 `compile` 按出现顺序编号。

合稿后通读全文，核对要旨、中心命题、结论和论证图是否一致，检查重复论证、术语和跨章引注编号，再编译并出稿：

```sh
node scripts/compile.mjs 任务目录
node scripts/build-paper.mjs 任务目录/research.json 合稿输出目录 --no-mindmap
```

`compile` 报错时改 `paper.tex` 或台账，不要手改 `research.json`——它每次都会被覆盖。
