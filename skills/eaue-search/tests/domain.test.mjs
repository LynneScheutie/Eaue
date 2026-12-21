import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import {
  buildPayload,
  compileTask,
  parseCitation,
  parseLedger,
  parseRuns,
  scanCitations,
} from "../scripts/core.mjs";
import { ROOT, example, read, write } from "./helpers.mjs";

const srcFile = (name) => readFileSync(join(ROOT, "examples", "task", name), "utf8");

test("台账解析：行数、枚举值与未找到来源标记正确", () => {
  const { rows, byId } = parseLedger(srcFile("sources.md"));

  assert.equal(rows.length, 6);
  assert.equal(byId.get("S1").kind, "statute");
  assert.equal(byId.get("S1").status, "verified");
  assert.equal(byId.get("S6").status, "not_found");
  assert.equal(byId.get("S3").kind, "judicial_interpretation");
  assert.equal(byId.has("S9"), false);
});

test("日志解析：运行编号、平台、检索式与字段齐全", () => {
  const runs = parseRuns(srcFile("log.md"));

  assert.equal(runs.length, 3);
  assert.equal(runs[0].id, "R1");
  assert.match(runs[0].platform, /裁判文书网/);
  assert.match(runs[0].query, /商标权/);
  assert.equal(runs[2].date, "2026-12-15");
  assert.match(runs[2].conclusion, /unverified|未逐字/);
});

test("引注解析与全文扫描：编号与定位分离，按序提取", () => {
  const c = parseCitation("S2@第四十五条");
  assert.equal(c.id, "S2");
  assert.equal(c.locator, "第四十五条");

  const citations = scanCitations("见[S1@第五十七条]与[S2@第四十五条]，另参[S1@第五十七条]");
  assert.equal(citations.length, 3);
  assert.equal(citations[0].id, "S1");
  assert.equal(citations[1].id, "S2");
  assert.equal(citations[2].locator, "第五十七条");
});

test("compileTask：示例结果、运行、警告与统计一致", () => {
  const dir = example();
  const result = compileTask(dir);

  assert.equal(result.results.length, 3);
  assert.deepEqual(result.results.map((r) => r.runId), ["R1", "R2", "R3"]);
  assert.deepEqual(result.results.map((r) => r.sourceId), ["S4", "S2", "S5"]);
  assert.equal(result.warnings.length, 2);
  assert.match(result.warnings[0], /S4/);
  assert.match(result.warnings[1], /S5/);

  const payload = buildPayload(result);
  assert.equal(payload.stats.resultCount, 3);
  assert.equal(payload.stats.runCount, 3);
  assert.equal(payload.stats.sourceCount, 6);
  assert.equal(payload.stats.unverifiedCount, 3);
  assert.equal(payload.skill, "eaue-search");
});

test("compileTask：悬空引注与 not_found 引用分别抛错", () => {
  const dangling = example();
  write(dangling, "report.md", read(dangling, "report.md").replace("[S5@第3页]", "[S7@第3页]"));
  assert.throws(() => compileTask(dangling), /S7/);

  const notFound = example();
  write(
    notFound,
    "report.md",
    read(notFound, "report.md").replace("{S2}[S2@第四十五条]", "{S6}[S6@第四十五条]"),
  );
  assert.throws(() => compileTask(notFound), /not_found/);
});

test("compileTask：台账列数不足时抛错", () => {
  const dir = example();
  const bad = read(dir, "sources.md").replace(
    "| S2 | statute | 中华人民共和国电子商务法第四十五条 |",
    "| S2 | statute |",
  );
  write(dir, "sources.md", bad);
  assert.throws(() => compileTask(dir), /列/);
});
