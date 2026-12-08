# Eaue Episteme

出典を起点に簡体字中国語の論文を書き上げる技能です。本文と台帳はプレーンテキストで書き、スクリプトでコンパイルしたあと、ページ脚注付きの Word を二版出力し、あとから検証できるビルド記録を残します。

## 書けるもの

題目と目標字数だけで成稿でき、既存の原稿を引き継いで直すこともできます。大学の論文、課程レポート、法学引注スタイルの論述が範囲です。本文は目標字数の ±3% に収め、章数は字数から決まり、結語は必ず最後に置きます。

## 検証できるもの

『法学引注手册』第2版に沿って、身元・版・原典の位置・論点の支持関係を確認します。原著は原作者名、翻訳書は原作者・訳者全員・版次・同一版のページを確認します。公開SNSのニュースは確定した結果と独立した一次資料を要求します。ビルド時に DOI・URL で出典の身元を検証し、書き出し後は `check-drift` で成果物が改変されていないか確認できます。

## 進め方

本文 `paper.tex`、出典 `sources.md`、検証 `audit.md` の3つのプレーンテキスト、1行1項目で書きます。本文には `\src{S3@第32页}` の位置マーカーだけを残し、引注の全文はスクリプトが台帳から展開します。モデルは組版に関与しません。

```sh
node scripts/compile.mjs タスクディレクトリ
node scripts/build-paper.mjs research.json 出力先 --east-asian-font 宋体
node scripts/check-drift.mjs 出力先
```

Word 二版の違い：研究版は `[S1]` の内部番号、照合リンク、字数行、研究上の限界を含みます。提出版は文末参考文献を `【1】` からの連番にし、研究上の限界を省きます。

## インストール

本リポジトリは技能ごとのフォルダ構成なので、`.agents/skills/eaue` に入れるときは `skills/eaue` の階層だけを使います。

```sh
git clone https://github.com/LynneScheutie/Eaue.git /tmp/eaue-src
mkdir -p .agents/skills
cp -R /tmp/eaue-src/skills/eaue .agents/skills/
```

実行には Node.js 22 が必要です。Word 生成ライブラリは同梱されています（[vendor/LICENSES.txt](vendor/LICENSES.txt)）。

## ディレクトリ

- `SKILL.md` — 執筆・検証・納品の要件
- `references/` — 版面マーカー、台帳、出典、検索、データ、引注のルール
- `examples/` — そのままコンパイルできるサンプルタスクと入力例
- `scripts/` — コンパイル、Word 二版の描画、出典検証、成果物の再確認
- `tests/` — 回帰テスト

## テスト

```sh
npm test
```

## 設計参考

[ペーパーワーク](https://github.com/jingzhe060905/paperwork) · [オープンドラフト](https://github.com/federicodeponte/opendraft) · [学術論文執筆スキル](https://github.com/xcl2005/academic-paper-writing-skill)
