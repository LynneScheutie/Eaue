# Eaue Episteme 2.1

面向简体中文课程论文的 Agent Skill：按题目和目标字数确定章节，检索并三轮核验法学引注，用纯文本 LaTeX 写作，定稿后导出两版 Word，可选 HTML 与 PPT。

## 安装

在项目根目录运行：

```sh
git clone https://github.com/LynneScheutie/eaue.git .agents/skills/eaue
```

调用 `$eaue`，给出题目和字数，例如「题目：比较法中的比例原则，正文 3000 字」。每篇论文使用独立任务目录，续接见 [阶段入口](references/workflow.md)。

## 结构

| 目录 | 内容 |
|---|---|
| `references/` | 阶段入口、写作格式、台账与交付规则 |
| `scripts/` | 编译、抽样、Word 渲染与 DOI 核验脚本（Node.js 22） |
| `examples/` | 完整用例与任务目录样例 |
| `tests/` | 流程与导出测试 |

写作阶段只产出三个纯文本文件：正文 `paper.tex`，来源 `sources.md`，核验 `audit.md`。正文只留 `\src{S3@第32页}` 这类位置标记，引注由脚本按台账展开。`compile` 生成 `research.json`，再渲染为研究版与提交版 Word。

```sh
node scripts/compile.mjs 任务目录
node scripts/build-paper.mjs 任务目录/research.json 输出目录
```

提交版 Word 的文件名直接使用文章题目；研究版固定为 `论文.docx`。

## 测试

```sh
npm test
```
