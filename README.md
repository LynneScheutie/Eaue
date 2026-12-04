# エウアエン

Node.js 22で動作確認済み。フォルダを `.agents/skills/eaue` に置くか、次のコマンドで導入します。

```sh
git clone https://github.com/LynneScheutie/eaue-episteme.git .agents/skills/eaue
```

依頼例　`$eaue 学術引文の検証方法、1800字`

[執筆と出力](SKILL.md) · [法学引注](references/legal-citation.md) · [入力仕様](references/research-data.md)

入力例は `examples/research.json` と `examples/case-cn-ai.json`。回帰テストは `npm test`。

設計参考　[ペーパーワーク](https://github.com/jingzhe060905/paperwork) · [オープンドラフト](https://github.com/federicodeponte/opendraft) · [学術論文執筆スキル](https://github.com/xcl2005/academic-paper-writing-skill)
