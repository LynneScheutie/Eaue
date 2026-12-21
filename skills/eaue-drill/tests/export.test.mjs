import assert from "node:assert/strict";
import { join } from "node:path";
import test from "node:test";
import { example, run, exists, read, temp, write } from "./helpers.mjs";

test("导出卡片 TSV 列数合法，已排程卡片按到期日前置", () => {
  const dir = example();
  assert.equal(run("compile.mjs", [dir]).status, 0);
  run("drill.mjs", [dir, "--date", "2026-01-01", "--grade", "Q1:good"]);

  const result = run("export-cards.mjs", [dir, "--date", "2026-01-02"]);
  assert.equal(result.status, 0, result.stderr);
  assert.ok(exists(dir, join("交付", "卡片.tsv")));

  const tsv = read(dir, join("交付", "卡片.tsv"));
  const rows = tsv.split(/\r?\n/).filter((l) => l && !l.startsWith("#"));
  assert.equal(rows.length, 4);
  for (const row of rows) assert.equal(row.split("\t").length, 3);

  const first = rows[0].split("\t");
  assert.match(first[2], /eaue-drill 商标法/);
  // Q1 已排程到 2026-01-02，应排在未排程卡片之前。
  assert.ok(rows.slice(1).every((r) => !r.includes("2026-01-02")));
});

test("缺少 questions.json 时导出退出 2", () => {
  const dir = temp();
  write(dir, "questions.md", "");
  const result = run("export-cards.mjs", [dir]);
  assert.equal(result.status, 2);
  assert.match(result.stderr, /questions.json/);
});

test("两次导出产物字节一致", () => {
  const d1 = example();
  const d2 = example();
  run("compile.mjs", [d1]);
  run("compile.mjs", [d2]);
  run("drill.mjs", [d1, "--date", "2026-01-01", "--grade", "Q1:good"]);
  run("drill.mjs", [d2, "--date", "2026-01-01", "--grade", "Q1:good"]);
  assert.equal(run("export-cards.mjs", [d1]).status, 0);
  assert.equal(run("export-cards.mjs", [d2]).status, 0);
  assert.equal(read(d1, join("交付", "卡片.tsv")), read(d2, join("交付", "卡片.tsv")));
});
