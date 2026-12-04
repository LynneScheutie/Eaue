# research.json

[入力例](../examples/research.json) · [引注](legal-citation.md)

## 論文

必須は title, abstract, keywords[], research_question, thesis, thesis_claims[], state, sections[], sources[], search_log[], limitations[]。完成稿 final は命題を支えるC番号が必要。審査稿 review は具体的な限界を記す。任意項目は subtitle, author（自稿のみ）, target_words（本文の漢字各1字、連続英数字1語）。

各章に heading, paragraphs[]。段落は接続文と論点の配列（句読点込み）。

```json
[{"id":"C1","type":"fact","text":"…","evidence":[{"source":"S1","relation":"support","locator":"第32页","reading":"…"}]}]
```

- 事実・数値は fact、直接引用は quote。support 必須、quote は全文必須。推論 inference は premises[] に循環しない前提C番号を記す。label は任意。
- 本文順にC1から脚注と同番、初出順にS1から採番。relation は support / qualify / counter。同じ出典・関係の箇所は統合。locator は提出用の位置、reading は裏付け内容。任意の url は該当箇所、verification_note はスキャン頁等の作業メモ。
- counter がなければ limitations に「未发现可核实的外部反证」と反例の根拠を記す。任意の counterexample は situation, grounds[]（C番号）, weakened_premise, revision。

## 出典

id, kind, work, language, authors, title, venue（出版社・誌名・文号等）, published（使用版の西暦年または日付）, access（fulltext / abstract / metadata）, accessed_on（YYYY-MM-DD）を記す。metadata は索引専用。版次は edition、報告期間や改正時点は version。citation は自動生成。旧入力は原典で新項目を補い、手入力の citation を削る。

- 公開資料は url または doi。checks[] は実際に開いた原典・公式目録の provider, url, date, title, author（筆頭者の姓または機関）, year（4桁文字列）。DOI 付きは独立二機関で照合し各記録に doi を付す。訳本は引注規則の追加項目必須。
- 提供ファイルは local_file（入力基準のパス、非公開）、file_sha256、local_reference（公開識別名）。機密パスは公開欄に書かない。
- 報道は全文URLと news に channel（official_site / official_account）, publisher, official_url（公式サイト上の身元確認先）を記す。[報道の裏付け](literature-search.md#報道と公式発表の扱い)必須。
- search_log[] は database, query, date, result と任意の url。手元資料のみなら空配列可。

## 出力

Word二版は表題16、著者14、本文・要旨・見出し12、脚注・文献10.5pt。format で statusLabel（final は null で非表示可）, abstractLabel, keywordLabel, keywordSeparator, limitationsHeading を設定する。提出版は内部番号・作業メモ・リンク機能を除き、書誌・位置・DOIを残す。研究版は照合リンクと字数付き。

- --east-asian-font でフォント指定。--layout-verified は同一条件で両版全頁を確認後に限る。未確認時は記録版・HTML・公開JSONに注記する。
- DOI 登録情報はオンライン照合し --doi-cache 指定先または入力隣の .eaue-cache.json を更新。通信不能時だけキャッシュ再照合可。不一致は停止。--offline でも書誌・照合記録・ファイルハッシュを検証する。
- 再検査は node scripts/check-drift.mjs 出力先。指紋が変わった場合と --full 指定時は再構築し段落・脚注を比較する。
