# paper.tex · 写作格式

模型只写三个纯文本文件：`paper.tex`、`sources.md`、`audit.md`。`research.json` 由 `compile` 生成，不手写、不手改。

```sh
node scripts/compile.mjs 任务目录
node scripts/build-paper.mjs 任务目录/research.json 合稿输出目录 --no-mindmap
```

`compile` 读取 `paper.tex`、`sources.md`、`audit.md`、`brief.json`，校验章节数与标题、C/S 编号顺序、前提存在性，写出 `research.json` 和 `research.audit.json`。任一不符即报错且不落盘。

## 文件骨架

```tex
\title{生存先于道德，但何以为生存？}
\subtitle{从中国人工智能发展谈国际竞争中的生存本位现实主义}
\author{作者姓名}
\begin{abstract}
摘要正文，200–300 字，不写引注。
\end{abstract}
\kw{生存本位现实主义、中国人工智能、出口管制}

\section{一、问题的提出}

普通散文直接写，不用任何标记。

\claim{需要引注的句子。}\src{S1@第32页}

\claim{另一句。}\src{S3@第1节;S7@第40页~qualify}

\claim{作者推论。}\pre{C2,C5}
```

`\question{}` 和 `\thesis{}` 可选；缺省时取 `brief.json` 的同名字段。

## 四个命令

| 命令 | 作用 |
|---|---|
| `\claim{句子}` | 把这句话变成一个带脚注的论点。必须配 `\src` 或 `\pre` |
| `\quote{原文}` | 逐字引用。必须配 `\src`，且来源须为 fulltext |
| `\src{S3@第32页}` | 来源与定位。多个来源用 `;` 分隔 |
| `\pre{C2,C5}` | 作者推论所依赖的前提，写本文的 C 号 |

可选补充：

| 命令 | 作用 |
|---|---|
| `\label{短标签}` | 论点在思维导图里的短名，缺省用整句 |
| `\note{扫描第8–9页}` | 核验备忘，只出现在研究版，不进提交版 |
| `~qualify` / `~counter` | 附在 `\src` 的定位后，标明限定或反向证据。缺省为 `support` |

`\pre` 和 `\src` 可以同时出现在一个论点上，用来标注"有来源支持的推论"。

## 编号由位置决定

正文不写 C 号、S 号。`compile` 按出现顺序编号：第一个带 `\claim` 或 `\quote` 的句子是 `C1`，其脚注号即 `C1` 的编号；来源按首次被引用的顺序编 `S1` 起。台账里用 `S1`、`C6` 指的是**这个最终编号**，所以调整段落顺序后编号会自动跟着变。

前提允许前向引用（`C4` 可以引用 `C8`），只禁止循环。这一点与原有校验器一致。

## 转义

`\ { } % & # _ $ ^ ~` 在正文里需要写成 `\\ \{ \} \% \& \# \_ \$ \^ \~`。中括号、书名号、引号不用转义。

## 为什么用 tex 而不是 Markdown

正文里只有四个命令，其余全是散文。`\claim{}` 和 `\src{}` 都是成对的花括号命令，解析时按括号配对切分，不受正文里已有括号、引号、书名号干扰；引注本身留在命令里，不混进散文，因此润色补丁可以改句子而永远碰不到来源和页码。

`research.json` 的 5.2 倍膨胀主要来自 JSON 结构（重复的 `sources`、嵌套的 `evidence`、缩进空白），同一份内容写成 tex 只有 1.4 倍。
