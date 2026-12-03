# EAUE

[日本語](#概要) · [简体中文](#简体中文) · [モデル比較](#モデル別の文章スコア)

## 概要

EAUE は、大学の授業向けレポートを簡体字中国語で自動起草する Codex スキルです。テーマと目標字数をもとに、題目の提案と選定、資料検索、構成案の作成、本文の生成、推敲を行います。標準版は本文を 2 回推敲し、実際の本文字数を記載した脚注付きの Word 文書（`.docx`）を出力します。

両版とも、冗長な表現や繰り返しを減らし、文章のつながりを整えるために Humanizer の編集ルールを利用します。[Humanizer の仕様](https://github.com/blader/humanizer/blob/main/SKILL.md)

### 推奨環境と比較

EAUE を使う環境として、まず **Codex** または **Claude Code** を推奨します。どちらもプロジェクト内のスキルを読み込めます。資料の確認と Word への出力には、ウェブ検索と Node.js の実行を利用できる環境が適しています。[Codex のスキルガイド](https://learn.chatgpt.com/docs/build-skills#where-codex-loads-local-skills) · [Claude Code のスキルガイド](https://code.claude.com/docs/en/skills)

Claude Code で使う場合は、リポジトリをプロジェクトの `.claude/skills/eaue` にクローンし、`/eaue` にテーマと目標字数を添えて実行します。

[モデル比較表](#モデル別の文章スコア)

### インストール

Codex のプロジェクトディレクトリで実行します。

```sh
git clone https://github.com/LynneScheutie/eaue.git .agents/skills/eaue
```

実行には Node.js が必要です。Word 出力用のライブラリはリポジトリに同梱されています。[Codex のスキル導入ガイド](https://learn.chatgpt.com/docs/build-skills#where-codex-loads-local-skills)

### 使い方

Codex で `$eaue` を呼び出し、テーマと目標字数を指定します。

```text
$eaue 主题：城市公共图书馆，字数：1800 字
```

授業名、重点を置く論点、引用形式などの指定があれば、あわせて入力できます。追加の希望を聞かれたときは `按默认` と返すと、既定の設定で進みます。

### Lite 版

EAUE Lite は、短いレポートや論点が明確なレポート向けです。題目候補と構成を絞り、推敲を 1 回に簡略化します。本文の自動生成、出典と本文の主張の照合、Word 脚注の確認は標準版と同様に行います。テーマと字数がそろえば作業を開始します。授業や書式の指定は最初の依頼に含められます。

クローンしたリポジトリ内の [`skills/eaue-lite`](skills/eaue-lite) フォルダを丸ごとプロジェクトの `.agents/skills/` にコピーし、Codex で呼び出します。

```text
$eaue-lite 主题：城市公共图书馆，字数：1200 字
```

### 引用の確認と制約

両版のワークフローでは、出典の書誌情報を確認し、本文の主張や引用を原典の該当箇所と照合します。出力された Word 文書では、本文の参照番号と脚注の対応も確認します。確認できる範囲は、検索の可否や原文へのアクセスに左右されます。ユーザーが提供した資料も、閲覧できる範囲で確認します。裏づけを確認できない記述は範囲を絞るか削除し、残る確認事項と検証上の制約を文書に記載します。Word の標準脚注を作成できない場合は文末注を使い、Word 出力自体ができない場合はコピー可能な簡体字中国語の全文を返します。

### 学術的公正性

利用前に、所属機関と授業の AI 利用規則を確認してください。提出前に原典を読み、主張・引用・脚注を自分で確認し、分析と結論に責任を持ってください。AI が生成した文章を、自分だけで書いたものとして提出しないでください。開示が求められる場合は、起草や推敲など、AI を使った範囲を明示してください。

## 简体中文

EAUE 是一个面向大学课程论文的 Codex 技能，可自动起草简体中文论文。给出主题和目标字数后，技能会拟定并选定题目、检索资料、编写提纲、生成正文并润色。标准版对正文进行两轮润色，输出带脚注的 Word 文档（`.docx`），并标注实际正文字数。

两个版本都使用 Humanizer 的编辑规则来减少冗余和重复，并改善行文衔接。[Humanizer 说明](https://github.com/blader/humanizer/blob/main/SKILL.md)

### 推荐环境与体验对比

使用 EAUE 时，优先推荐 **Codex** 或 **Claude Code**。两者都能加载项目内的技能。建议在可联网检索并能运行 Node.js 的环境中使用，以便核对资料和导出 Word。[Codex 技能指南](https://learn.chatgpt.com/docs/build-skills#where-codex-loads-local-skills) · [Claude Code 技能指南](https://code.claude.com/docs/en/skills)

使用 Claude Code 时，将仓库克隆到项目的 `.claude/skills/eaue`，输入 `/eaue` 并附上主题和目标字数。

[查看模型对比表](#モデル別の文章スコア)

### 安装

在 Codex 项目目录中运行以下命令。

```sh
git clone https://github.com/LynneScheutie/eaue.git .agents/skills/eaue
```

运行需要 Node.js。Word 导出所用的库已随仓库提供。[Codex 技能安装说明](https://learn.chatgpt.com/docs/build-skills#where-codex-loads-local-skills)

### 使用

在 Codex 中调用 `$eaue`，并给出主题和目标字数。

```text
$eaue 主题：城市公共图书馆，字数：1800 字
```

如有课程名称、写作重点或引用格式要求，可以一并说明。如果收到询问且没有额外要求，回复「按默认」即可按默认设置继续。

### Lite 版

EAUE Lite 适用于篇幅较短或论题明确的课程论文。它减少备选题目、简化提纲，并将润色缩短为一轮。它与标准版一样自动生成正文、核对出处能否支持正文论断，并检查 Word 脚注。主题和字数齐全后即可开始，课程或格式要求可在首次请求时一并说明。

将克隆下来的仓库中的 [`skills/eaue-lite`](skills/eaue-lite) 文件夹完整复制到项目的 `.agents/skills/` 中，再在 Codex 中调用。

```text
$eaue-lite 主题：城市公共图书馆，字数：1200 字
```

### 引用核验与限制

两个版本的工作流程都会核对来源的书目信息，并将正文论断和引语与原文相应位置比对。导出 Word 后，也会检查正文的引用编号与脚注是否对应。核验范围取决于能否检索和访问原文，用户提供的资料也会在可读范围内纳入核验。对于缺少证据支撑的表述，流程会缩小其范围或将其删除，并在文档中注明仍待核实的事项和核验限制。无法创建 Word 原生脚注时，改用文末注。无法导出 Word 时，提供可复制的简体中文全文。

### 学术诚信

使用前，请确认所属机构和课程对 AI 使用的规定。提交前，请阅读原始资料，自行核对论断、引语和脚注，并对分析和结论负责。请勿将 AI 生成的文字作为自己独立撰写的内容提交。需要披露时，请说明在起草、润色等环节使用 AI 的范围。

<a name="model-writing-comparison"></a>

## モデル別の文章スコア

原スコアは、英語の動画台本を評価する ToneBench の Writing Score です。各モデルは Writing Elo が最も高かった設定を掲載しています。補正係数には、メンテナー自身の使用感を反映しています。[ToneBench ランキング](https://benchmark.towardsai.com/) · [評価方法](https://benchmark.towardsai.com/methodology.html)

<!-- writing-comparison:start -->

```mermaid
---
config:
  theme: base
  fontFamily: "system-ui, sans-serif"
  xyChart:
    width: 880
    height: 854
    titlePadding: 15
    xAxis:
      labelPadding: 11
      showTick: false
      showAxisLine: false
    yAxis:
      labelPadding: 9
      showAxisLine: false
  themeCSS: |
    .chart-title, .plot, .left-axis, .top-axis { transform-box: view-box; transform-origin: center; transform: scale(0.93); }
    .background { rx: 16px; }
    .plot rect { rx: 5px; }
  themeVariables:
    xyChart:
      backgroundColor: "#101511"
      titleColor: "#f0f6f1"
      xAxisLabelColor: "#dce7df"
      xAxisLineColor: "#87968c"
      xAxisTickColor: "#87968c"
      yAxisLabelColor: "#dce7df"
      yAxisTitleColor: "#dce7df"
      yAxisLineColor: "#87968c"
      yAxisTickColor: "#87968c"
      plotColorPalette: "#39d678"
---
xychart-beta horizontal
  title "調整後指数（GPT-6 Astra = 100）"
  x-axis ["Claude Fable 5.2 · 104.9", "Claude Opus 5.5 · 104.3", "Claude Sonnet 5.5 · 103.7", "GPT-6.2 Sol · 103.3", "GPT-6.2 Astra · 103.0", "GPT-6 Sol · 102.2", "GPT-5.6 Sol · 102.1", "GPT-6.1 Terra · 101.3", "Claude Haiku 5.5 · 101.1", "GPT-6.1 Sol · 100.5", "GPT-6 Astra · 100.0", "Gemini 4 Hydrogen · 99.8", "GPT-6 Luna · 98.9", "Gemini 4 Carbon · 98.8", "Gemini 4 Neon · 98.7", "Mistral Large 4 · 98.6", "Muse Wonder · 97.0", "Gemini 4 Argon · 95.3", "Grok 4.7 · 94.6", "Kimi K3.1 Pro · 76.8", "Qwen4 Max · 76.6", "DeepSeek V4.1 Flash · 74.9", "GLM-5.3 · 74.5", "DeepSeek V4 Pro 0813 · 73.9"]
  y-axis 0 --> 110
  bar [104.9, 104.3, 103.7, 103.3, 103.0, 102.2, 102.1, 101.3, 101.1, 100.5, 100.0, 99.8, 98.9, 98.8, 98.7, 98.6, 97.0, 95.3, 94.6, 76.8, 76.6, 74.9, 74.5, 73.9]
```

<br>

### スコア明細

2026-12-03 時点のデータを使用しています。原スコアを基準値の 80.85 で割り、100 を掛けて換算指数を求めます。これに表の補正係数を掛けた値が調整後指数です。

| モデル | 測定時の設定 | 原スコア | 換算指数 | 補正係数 | 調整後指数 |
| --- | --- | ---: | ---: | ---: | ---: |
| Claude Fable 5.2 | 最大 | 84.78 | 104.9 | 1.00 | **104.9** |
| Claude Opus 5.5 | 最大 | 84.34 | 104.3 | 1.00 | **104.3** |
| Claude Sonnet 5.5 | 最大 | 83.82 | 103.7 | 1.00 | **103.7** |
| GPT-6.2 Sol | 低 | 83.51 | 103.3 | 1.00 | **103.3** |
| GPT-6.2 Astra | 中 | 83.24 | 103.0 | 1.00 | **103.0** |
| GPT-6 Sol | 最大 | 82.63 | 102.2 | 1.00 | **102.2** |
| GPT-5.6 Sol | 低 | 82.54 | 102.1 | 1.00 | **102.1** |
| GPT-6.1 Terra | 高 | 81.92 | 101.3 | 1.00 | **101.3** |
| Claude Haiku 5.5 | 最大 | 81.71 | 101.1 | 1.00 | **101.1** |
| GPT-6.1 Sol | 低 | 81.27 | 100.5 | 1.00 | **100.5** |
| GPT-6 Astra | 最大 | 80.85 | 100.0 | 1.00 | **100.0** |
| Gemini 4 Hydrogen | 推論量：高 | 80.71 | 99.8 | 1.00 | **99.8** |
| GPT-6 Luna | 高 | 79.93 | 98.9 | 1.00 | **98.9** |
| Gemini 4 Carbon | 推論量：高 | 79.91 | 98.8 | 1.00 | **98.8** |
| Gemini 4 Neon | 推論量：低 | 79.81 | 98.7 | 1.00 | **98.7** |
| Mistral Large 4 | 高 | 79.68 | 98.6 | 1.00 | **98.6** |
| Muse Wonder | 最大 | 78.39 | 97.0 | 1.00 | **97.0** |
| Gemini 4 Argon | 推論量：高 | 77.05 | 95.3 | 1.00 | **95.3** |
| Grok 4.7 | 高 | 76.49 | 94.6 | 1.00 | **94.6** |
| Kimi K3.1 Pro | 最大 | 82.74 | 102.3 | 0.75 | **76.8** |
| Qwen4 Max | 推論モード：オン | 82.60 | 102.2 | 0.75 | **76.6** |
| DeepSeek V4.1 Flash | 最大 | 80.77 | 99.9 | 0.75 | **74.9** |
| GLM-5.3 | 最大 | 80.36 | 99.4 | 0.75 | **74.5** |
| DeepSeek V4 Pro 0813 | 最大 | 79.65 | 98.5 | 0.75 | **73.9** |

<!-- writing-comparison:end -->

### スコアの更新

[スクリプトのモデル一覧](scripts/update-writing-comparison.mjs)を編集し、リポジトリのルートで以下のコマンドを実行すると、グラフと表が更新されます。

调整分数或增删模型时，编辑[脚本里的模型列表](scripts/update-writing-comparison.mjs)，再在仓库根目录运行以下命令。图表和表格会一起更新。

```sh
node scripts/update-writing-comparison.mjs
```
