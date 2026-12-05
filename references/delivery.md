# 导出 · 第 20–22 步

20. `ppt=true` 时，将 [PPT Master](../../../upstream/ppt-master.tar.xz) 离线解包到临时目录。在下列命令中填入实际绝对路径。

    ```sh
    run_dir=$(mktemp -d) &&
      tar -xJf '/Eaue 项目绝对路径/upstream/ppt-master.tar.xz' -C "$run_dir" &&
      printf '%s\n' "$run_dir/ppt-master/SKILL.md"
    ```

    读取打印的技能入口，依其适用流程生成可编辑 PPTX。用正式题目、最终命题和证据摘要制作幻灯片，将 PPTX 保存在任务目录并登记到 `job.json`。Python 依赖见解包目录中的 `requirements.txt`。
21. html=true 时使用 Eaue 的离线论证图导出及 C/S 链接。
22. 先编译，再用统一入口导出两版 Word、明文种子 Markdown 和选定附件。交付前核验两版分页、脚注、字数及附件。存档可从任务目录复查。

    两版内容有别：研究版带 `[S1]` 内部编号、核对链接、字数行和研究局限；提交版采用原生连续页下脚注，每次完整标注出处和具体页码、条文或段落。转述在完整引注前加“参见”，直引列完整引注。`【1】` 起的编号仅用于文末参考文献表。提交版省略研究局限、核对链接和字数行。研究局限只进研究版，它是给作者和审稿人看的，不是投稿正文。

```sh
node scripts/compile.mjs 任务目录
node scripts/workflow.mjs export 任务目录/job.json 任务目录/research.json 交付目录
```

`research.json` 必须由 `compile` 从 `paper.tex` 和台账生成，`audit` 字段指向 `compile` 写出的 `research.audit.json`。手改 `research.json` 会导致指纹校验失败。

job.json 的 `title` 为正式题目（副题用“——”连接），`ppt, html` 是布尔值，`audit` 是最后核验记录路径，`rounds` 是各轮的 `snapshot, plan` 路径。ppt=true 另有 `pptx`。路径以 job.json 所在目录为基准。research.json 的 target_words 与 job.words 一致。

最终 audit 保留 [三轮核验](sources.md)，每条定位引用用实际 C 号、S 号、locator 和 relation。`compile` 已按正文位置重排编号；把 `paper_sha256` 填为最终 research.json 的文件 SHA-256。只有离线时添加 `--offline`，两版全页已检查时添加 `--layout-verified`。
