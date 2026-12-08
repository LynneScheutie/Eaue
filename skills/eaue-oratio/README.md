# Eaue Oratio 1.0

中文、英文、日文、韩文通用文章与演讲稿写作技能。与 Eaue Episteme 同构：阶段化流程、纯文本正文、台账核验、脚本编译、Markdown 与 Word 同源交付。区别在文体——论文归 Episteme，社媒短稿归 Eaue SNS，这里管日常文章与上台说话。

## 能写什么

演讲稿、致辞、主持词、讲话稿、议论文、时评、叙事散文、随笔、科普说明、书评影评，以及用户给范文的其它文体。按[文体档案](skills/eaue-oratio/references/plan.md#文体档案)确认语体、结构与语速，再动笔。

## 结构

| 目录 | 内容 |
|---|---|
| `skills/eaue-oratio/SKILL.md` | 技能入口：需求、只写纯文本、事实核验、交付 |
| `skills/eaue-oratio/references/` | 阶段规则：`workflow` `plan` `format` `sources` `draft` `revise` `delivery` |
| `skills/eaue-oratio/scripts/` | Node.js 22 脚本：编译、语体检查、导出、检查点、同步 |
| `skills/eaue-oratio/vendor/` | 打包的 docx 生成库（MIT，见 LICENSES.txt） |
| `skills/eaue-oratio/tests/` | `node --test` 用例，覆盖解析、编译、导出、检查点、lint |
| `skills/eaue-oratio/examples/speech-task/` | 可直接编译导出的示例任务 |

## 流程

1. 登记需求，定文体档位（`request.json`）。
2. 定题目与结构，确认交付选项（`outline.json`、`job.json`）。
3. 建任务目录：`node skills/eaue-oratio/scripts/stage.mjs init 父目录 request.json`。
4. 查资料写 `sources.md`，两轮核验后在正文用 `[S1@第 45 页]` 引用。
5. 分节写 `article.txt`，只写「`# 小节` + 段落」。
6. `node scripts/compile.mjs 任务目录` 看字数、时长与结构偏差。
7. `node scripts/lint.mjs 任务目录` 看长句、空话、重复、数字读法。
8. 定稿：`job.json` 的 `status` 改 `final`，再导出。

```sh
node skills/eaue-oratio/scripts/export.mjs 任务目录 交付目录 [--large-print]
```

交付目录得到 `文章原文.md` 与 `<题目>.docx`；`job.json` 的 `options` 里 `cue_card`、`slides_outline`、`large_print` 为真时加 `提词卡.md`、`幻灯片大纲.md`、大字朗读版。

Word 规格：A4，上下 2.54 cm、左右 2.5 cm，黑体标题、宋体正文（12 磅）、1.5 倍行距、首行缩进 2 字符、页脚居中页码、文末「注释」区，引注在正文用上标序号。

## 安装与同步

本仓库是唯一原本。安装或更新到 DSH：

```sh
node skills/eaue-oratio/scripts/sync.mjs          # 覆盖 ~/.dsh/skills/eaue-oratio
node skills/eaue-oratio/scripts/sync.mjs --check  # 只报告差异
```

Codex 用 `.codex-plugin/plugin.json` 指向本目录即可，不再复制第二份。

## 测试

```sh
cd skills/eaue-oratio && npm test
```

## 与其它技能的分工

- `eaue`（Eaue Episteme）：学术论文、法学引注、三轮核验。
- `eaue-sns`：微信公众号、知乎、小红书等公开社媒短稿。
- `eaue-oratio`：日常文章、演讲稿、致辞、主持词、评论与说明文。
- `ppt-master`：需要可编辑 PPTX 时使用；本技能只给幻灯片大纲。

第三方许可见 `skills/eaue-oratio/vendor/LICENSES.txt`，转发时保留原许可与署名。