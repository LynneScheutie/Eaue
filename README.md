# EAUE

[概要](#概要) · [モデル比較](#モデル別の文章スコア)

## 概要

EAUE は、簡体字中国語の大学レポートを作成するスキルです。標準版の `$eaue` は、題目と目標字数をもとに出典を調べ、[2.1 の LaTeX ワークフロー](#21-の-latex-ワークフロー)から脚注付きの Word 二版を生成します。短いレポートには、本リポジトリの [`$eaue-lite`](skills/eaue-lite) が使えます。

標準版は本リポジトリと [Eaue Episteme](https://github.com/LynneScheutie/Eaue-Episteme) に収録されており、どちらも `$eaue` で呼び出します。同じプロジェクトでは、標準版のインストール元を一方に統一してください。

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
$eaue テーマ：都市の公共図書館、目標字数：1800 字
```

授業名、重点を置く論点、引用形式などの指定があれば、あわせて入力できます。追加の希望がなければ、既定の設定で進めるよう伝えてください。

### Lite 版

EAUE Lite は、短いレポートや論点が明確なレポート向けです。題目候補と構成を絞り、推敲を 1 回に簡略化します。本文の自動生成、出典と本文の主張の照合、Word 脚注の確認は標準版と同様に行います。テーマと字数がそろえば作業を開始します。授業や書式の指定は最初の依頼に含められます。

クローンしたリポジトリ内の [`skills/eaue-lite`](skills/eaue-lite) フォルダを丸ごとプロジェクトの `.agents/skills/` にコピーし、Codex で呼び出します。

```text
$eaue-lite テーマ：都市の公共図書館、目標字数：1200 字
```

### 引用の確認と制約

両版のワークフローでは、出典の書誌情報を確認し、本文の主張や引用を原典の該当箇所と照合します。出力された Word 文書では、本文の参照番号と脚注の対応も確認します。確認できる範囲は、検索の可否や原文へのアクセスに左右されます。ユーザーが提供した資料も、閲覧できる範囲で確認します。裏づけを確認できない記述は範囲を絞るか削除し、残る確認事項と検証上の制約を文書に記載します。Word の標準脚注を作成できない場合は文末注を使い、Word 出力自体ができない場合はコピー可能な簡体字中国語の全文を返します。

### 学術的公正性

利用前に、所属機関と授業の AI 利用規則を確認してください。提出前に原典を読み、主張・引用・脚注を自分で確認し、分析と結論に責任を持ってください。AI が生成した文章を、自分だけで書いたものとして提出しないでください。開示が求められる場合は、起草や推敲など、AI を使った範囲を明示してください。

### 2.1 の LaTeX ワークフロー

2.1 では、暗号化した指示文の代わりに、三つのプレーンテキストを書き出します。本文は `paper.tex`、出典と検証は `sources.md` と `audit.md` です。本文には `\src{S3@第32页}` のような位置指定だけを残し、注の全文は台帳からスクリプトが展開します。

```sh
node scripts/compile.mjs タスクディレクトリ
node scripts/build-paper.mjs タスクディレクトリ/research.json 出力ディレクトリ
```

`compile` は `research.json` を生成し、Word はそこから二版を描画します。研究版は `论文.docx`、投稿版は記事の題名をそのままファイル名にします。投稿版の脚注は、参考文献番号への参照ではなく、毎回すべての書誌情報と該当箇所を記します。

<a name="model-writing-comparison"></a>

## モデル別の文章スコア

原スコアは、英語の動画台本を評価する ToneBench の Writing Score です。各モデルについて、公開データにある最も高い推論設定のスコアを掲載しています。「高」や「オン」は公開データで確認できる設定です。サービスで選べる上限とは異なる場合があります。[ToneBench ランキング](https://benchmark.towardsai.com/) · [評価方法](https://benchmark.towardsai.com/methodology.html)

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
  x-axis ["Claude Fable 5.2 · 104.9", "Claude Opus 5.5 · 104.3", "Claude Sonnet 5.5 · 103.7", "GPT-6.2 Astra · 103.1", "GPT-6.2 Sol · 102.6", "GPT-6 Sol · 102.2", "GPT-6.1 Terra · 101.4", "Claude Haiku 5.5 · 101.1", "GPT-5.6 Sol · 100.8", "GPT-6.1 Sol · 100.5", "GPT-6 Astra · 100.0", "Gemini 4 Hydrogen · 99.8", "GPT-6 Luna · 99.0", "Gemini 4 Carbon · 98.8", "Mistral Large 4 · 98.6", "Gemini 4 Neon · 97.0", "Muse Wonder · 97.0", "Gemini 4 Argon · 95.3", "Grok 4.7 · 94.6", "Kimi K3.1 Pro · 76.8", "Qwen4 Max · 76.6", "DeepSeek V4.1 Flash · 74.9", "GLM-5.3 · 74.5", "DeepSeek V4 Pro 0813 · 73.9"]
  y-axis 0 --> 110
  bar [104.9, 104.3, 103.7, 103.1, 102.6, 102.2, 101.4, 101.1, 100.8, 100.5, 100.0, 99.8, 99.0, 98.8, 98.6, 97.0, 97.0, 95.3, 94.6, 76.8, 76.6, 74.9, 74.5, 73.9]
```

<br>

### スコア明細

2026-12-03 時点のデータを使用しています。原スコアを基準値の 80.85 で割り、100 を掛けて換算指数を求めます。この換算指数に、メンテナー自身の使用感に基づく倍率を掛けた値が調整後指数です。

| モデル | 測定時の設定 | 原スコア | 換算指数 | 調整後指数 |
| --- | --- | ---: | ---: | ---: |
| Claude Fable 5.2 | 最大 | 84.78 | 104.9 | **104.9** |
| Claude Opus 5.5 | 最大 | 84.34 | 104.3 | **104.3** |
| Claude Sonnet 5.5 | 最大 | 83.82 | 103.7 | **103.7** |
| GPT-6.2 Astra | 最大 | 83.32 | 103.1 | **103.1** |
| GPT-6.2 Sol | 最大 | 82.98 | 102.6 | **102.6** |
| GPT-6 Sol | 最大 | 82.63 | 102.2 | **102.2** |
| GPT-6.1 Terra | 最大 | 81.99 | 101.4 | **101.4** |
| Claude Haiku 5.5 | 最大 | 81.71 | 101.1 | **101.1** |
| GPT-5.6 Sol | ウルトラ | 81.53 | 100.8 | **100.8** |
| GPT-6.1 Sol | 最大 | 81.29 | 100.5 | **100.5** |
| GPT-6 Astra | 最大 | 80.85 | 100.0 | **100.0** |
| Gemini 4 Hydrogen | 推論量：高 | 80.71 | 99.8 | **99.8** |
| GPT-6 Luna | 最大 | 80.01 | 99.0 | **99.0** |
| Gemini 4 Carbon | 推論量：高 | 79.91 | 98.8 | **98.8** |
| Mistral Large 4 | 高 | 79.68 | 98.6 | **98.6** |
| Gemini 4 Neon | 推論量：高 | 78.45 | 97.0 | **97.0** |
| Muse Wonder | 最大 | 78.39 | 97.0 | **97.0** |
| Gemini 4 Argon | 推論量：高 | 77.05 | 95.3 | **95.3** |
| Grok 4.7 | 高 | 76.49 | 94.6 | **94.6** |
| Kimi K3.1 Pro | 最大 | 82.74 | 102.3 | **76.8** |
| Qwen4 Max | 推論モード：オン | 82.60 | 102.2 | **76.6** |
| DeepSeek V4.1 Flash | 最大 | 80.77 | 99.9 | **74.9** |
| GLM-5.3 | 最大 | 80.36 | 99.4 | **74.5** |
| DeepSeek V4 Pro 0813 | 最大 | 79.65 | 98.5 | **73.9** |

<!-- writing-comparison:end -->

### スコアの更新

[スクリプトのモデル一覧](scripts/update-writing-comparison.mjs)を編集し、リポジトリのルートで以下のコマンドを実行すると、グラフと表が更新されます。

```sh
node scripts/update-writing-comparison.mjs
```
