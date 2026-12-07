# Eaue Lite

[使い方](#使い方) · [モデル比較](#モデル別の文章スコア)

Eaue Lite は、短い大学レポートや論点が明確なレポートを簡体字中国語で作成するスキルです。題目と目標字数から構成を組み、出典を確認し、脚注付きの Word 文書を出力します。研究・法学引注向けの標準版 `$eaue` は [Eaue Episteme](https://github.com/LynneScheutie/Eaue-Episteme) にあります。

## インストール

Codex のプロジェクトディレクトリで実行します。コピー対象は [`skills/eaue-lite`](skills/eaue-lite) フォルダ全体です。実行には Node.js が必要です。Word 出力用のライブラリはスキルに同梱されています。

```sh
git clone https://github.com/LynneScheutie/eaue.git ../eaue-lite-source
mkdir -p .agents/skills
cp -R ../eaue-lite-source/skills/eaue-lite .agents/skills/
```

## 使い方

テーマと目標字数を指定します。授業名、重点を置く論点、引用形式などの指定があれば、最初の依頼に含められます。

```text
$eaue-lite テーマ：都市の公共図書館、目標字数：1200 字
```

検索の可否や原文へのアクセスに応じて、出典の書誌情報と本文の主張を照合します。利用前に所属機関や授業の AI 利用規則を確認し、提出前に原典・引用・脚注を確認してください。

旧標準版のファイルは[整理前の履歴](https://github.com/LynneScheutie/eaue/tree/4b1e64a6f852aa5cd4b1acfb126bf6cfb89396cb)で確認できます。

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
