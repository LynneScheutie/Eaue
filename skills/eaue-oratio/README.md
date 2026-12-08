# Eaue Oratio 1.0

中国語・英語・日本語・韓国語の汎用文章とスピーチ原稿を書く技能です。Eaue Episteme と同じ構造で、段階的な流れ、プレーンテキストの本文、台帳での検証、スクリプトでのコンパイル、Markdown と Word の同一原稿からの納品を備えます。違いは文体——論文は `eaue`、SNS の短稿は `eaue-sns`、ここは日常の文章と人前で話す原稿を扱います。

## 書けるもの

スピーチ原稿、祝辞、司会進行、挨拶、議論文、時評、叙事随筆、エッセイ、科普説明、書評・映画評、そして利用者が見本を渡したその他の文体。まず[文体档案](references/plan.md#文体档案)で語体・構成・話速を確認してから書き始めます。

## インストール

本体は技能ごとのフォルダ構成なので、`.agents/skills/eaue-oratio` に入れるときはこの階層だけを使います。

```sh
git clone https://github.com/LynneScheutie/Eaue.git /tmp/eaue-src
mkdir -p .agents/skills
cp -R /tmp/eaue-src/skills/eaue-oratio .agents/skills/
```

Codex 側は `plugin.json` を本ディレクトリに向ければ、二つ目のコピーは要りません。実行には Node.js 22 が必要です。

## 構成

| ディレクトリ | 内容 |
|---|---|
| `SKILL.md` | 技能の入口：要件、プレーンテキストだけを書くこと、事実検証、納品 |
| `references/` | 段階ルール：`workflow` `plan` `format` `sources` `draft` `revise` `delivery` |
| `scripts/` | Node.js 22 のスクリプト：コンパイル、語体チェック、書き出し、チェックポイント、同期 |
| `vendor/` | 同梱の docx 生成ライブラリ（MIT、`LICENSES.txt` 参照） |
| `tests/` | `node --test` の用例：解析、コンパイル、書き出し、チェックポイント、lint |
| `examples/speech-task/` | そのままコンパイル・書き出しできるサンプルタスク |

## 流れ

1. 要件を登録し、文体の段位を決める（`request.json`）。
2. 題目と構成を決め、納品オプションを確認する（`outline.json`、`job.json`）。
3. タスクディレクトリを作る：`node scripts/stage.mjs init 親ディレクトリ request.json`。
4. 資料を調べて `sources.md` を書き、二巡の検証のあと本文で `[S1@第 45 页]` の形で引用する。
5. 節ごとに `article.txt` を書く。書くのは「`# 小節` ＋ 段落」だけ。
6. `node scripts/compile.mjs タスクディレクトリ` で字数・長さ・構成のずれを見る。
7. `node scripts/lint.mjs タスクディレクトリ` で長文、空語、重複、数字の読み方を見る。
8. 定稿：`job.json` の `status` を `final` にしてから書き出す。

```sh
node scripts/export.mjs タスクディレクトリ 納品ディレクトリ [--large-print]
```

納品ディレクトリには `文章原文.md` と `<題目>.docx` ができ、`job.json` の `options` で `cue_card`、`slides_outline`、`large_print` を真にすると `提词卡.md`、`幻灯片大纲.md`、大字朗読版が加わります。

Word の仕様：A4、上下 2.54 cm・左右 2.5 cm、見出しは黒体、本文は宋体 12 ポンド、1.5 倍行間、先頭行 2 字下げ、フッター中央にページ番号、文末に「注釈」欄、引注は本文中で上付き番号。

## テスト

```sh
npm test
```

## 分担

- `eaue`（Eaue Episteme）：学術論文、法学引注、出典検証。
- `eaue-lite`：短い課程レポート。
- `eaue-sns`：微信公衆号、知乎、小紅書など公開SNS向けの短稿。
- `eaue-oratio`：日常の文章、スピーチ原稿、祝辞、司会、評論と説明文。

サードパーティのライセンスは `vendor/LICENSES.txt` にあります。再配布時は原ライセンスとクレジットを残してください。
