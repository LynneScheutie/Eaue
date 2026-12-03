# EAUE

[日本語](#概要) · [简体中文](#简体中文)

## 概要

EAUE は、大学の授業向けレポートを簡体字中国語で自動起草する Codex スキルです。テーマと目標字数をもとに、題目の提案と選定、資料検索、構成案の作成、本文の生成、推敲を行います。標準版は本文を 2 回推敲し、実際の本文字数を記載した脚注付きの Word 文書（`.docx`）を出力します。

両版とも、冗長な表現や繰り返しを減らし、文章のつながりを整えるために Humanizer の編集ルールを利用します。[Humanizer の仕様](https://github.com/blader/humanizer/blob/main/SKILL.md)

### 推奨環境と比較

EAUE を使う環境として、まず **Codex** または **Claude Code** を推奨します。どちらもプロジェクト内のスキルを読み込めます。資料の確認と Word への出力には、ウェブ検索と Node.js の実行を利用できる環境が適しています。[Codex のスキルガイド](https://learn.chatgpt.com/docs/build-skills#where-codex-loads-local-skills) · [Claude Code のスキルガイド](https://code.claude.com/docs/en/skills)

Claude Code で使う場合は、リポジトリをプロジェクトの `.claude/skills/eaue` にクローンし、`/eaue` にテーマと目標字数を添えて実行します。

![公開の長編創作ベンチマークに基づくモデル比較。GPT-6 Astra を 100 とし、各モデルの原スコアと調整後の指数を表示。](docs/writing-index.svg)

図は、2026 年 12 月 3 日に取得した EQ-Bench の長編創作スコアを使用しています。各モデルの原スコアを GPT-6 Astra の 82.8 で割り、100 を掛けた値が換算指数です。この README 独自の比較ルールとして、中国本土の開発元のモデルには、換算後に 0.75 を掛けています。図中の「Benchmark」は原スコア、「Index」は調整後の指数です。このベンチマークの評価対象はモデルの英語創作出力です。EAUE 利用時の簡体字中国語のレポート品質、引用の精度、Word 出力、実行環境ごとの使い勝手は、別途検証が必要です。[EQ-Bench Longform Creative Writing](https://eqbench.com/creative_writing_longform.html)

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

![基于公开长篇创作榜单的模型对比。GPT-6 Astra 为 100，各模型同时显示原始分和调整后指数。](docs/writing-index.svg)

图表采用 2026 年 12 月 3 日查阅的 EQ-Bench 长篇创作评分。每个模型的原始分除以 GPT-6 Astra 的 82.8，再乘以 100，得到换算指数。本 README 采用额外的比较规则，中国大陆厂商的模型在换算后再乘以 0.75。图中的「Benchmark」为原始分，「Index」为调整后指数。该榜单评估模型的英语创作输出。EAUE 的简体中文论文质量、引用准确性、Word 导出和各运行环境的使用体验仍需另行实测。[EQ-Bench Longform Creative Writing](https://eqbench.com/creative_writing_longform.html)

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
