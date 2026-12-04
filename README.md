# エウアエン · Eaue Episteme

出典を起点に、大学レポートから法学引注まで一貫して組み立てる執筆スキル。同じ入力から、脚注付きの Word 二版・オフラインの論証マップ・検証記録をまとめて出力します。

## できること

- 題目と字数だけから、脚注付きの簡体字中国語レポート（Word 二版）を組み立てる
- 文献調査を並行して走らせ、原著者・訳者・版・該当頁を照合する
- 法学引注に沿って、出典と該当箇所を毎回示す
- 章ごとの論点と出典の対応を可視化する、オフラインで動く HTML 論証マップ
- 生成物の取り違えや改変を検知する（build-manifest / snapshot）

## 動作環境

Node.js 22。

## 導入

```sh
git clone https://github.com/LynneScheutie/Eaue-Episteme.git .agents/skills/eaue
```

フォルダを `.agents/skills/eaue` に置いても同じように動きます。

## 使い方

依頼例　`$eaue 学術引文の検証方法、1800字`

```sh
node scripts/build-paper.mjs research.json 出力先
```

入力は `research.json` にまとめます。保存時に出典との照合が自動で走り、段落・脚注・改頁、マップの章と出典対応を確認します。Word を直接手直しせず、入力から作り直すのが前提です。

## 構成

- [SKILL.md](SKILL.md) — 執筆・引注・納品の手順
- `references/` — 文献調査（[literature-search](references/literature-search.md)）、研究データ（[research-data](references/research-data.md)）、法学引注（[legal-citation](references/legal-citation.md)）
- `examples/` — `research.json`、`case-cn-ai.json`
- `scripts/` — 組版（`build-paper`）、Word 出力（`render-docx`）、マップ生成（`render-map`）、出典検証（`verify-sources`）、差分検知（`check-drift`）、引注処理（`legal-citation`）、根拠整理（`evidence`）、記録（`paper-snapshot`）、作業先管理（`paper-workspace`）、本文抽出（`docx-text`）
- `tests/` — 回帰テスト
- `assets/` — マップの CSS と JS
- `vendor/` — docx 生成（[LICENSES.txt](vendor/LICENSES.txt)）

## テスト

```sh
npm test
```

## 設計参考

[ペーパーワーク](https://github.com/jingzhe060905/paperwork) · [オープンドラフト](https://github.com/federicodeponte/opendraft) · [学術論文執筆スキル](https://github.com/xcl2005/academic-paper-writing-skill)
