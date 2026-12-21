import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import {
  parseNotes,
  parseSources,
  extractRefs,
  renderTsv,
  validate,
} from "../scripts/core.mjs";
import { example, read, run, write } from "./helpers.mjs";

test("示例任务端到端编译通过，交付文件齐全且内容正确", () => {
  const dir = example();
  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 0, res.stderr);

  const notePath = join(dir, "交付", "精读笔记.md");
  const cardPath = join(dir, "交付", "卡片.tsv");
  const jsonPath = join(dir, "reading.json");
  assert.ok(existsSync(notePath));
  assert.ok(existsSync(cardPath));
  assert.ok(existsSync(jsonPath));

  const json = JSON.parse(read(dir, "reading.json"));
  assert.equal(json.stats.steps, 4);
  assert.equal(json.stats.concepts, 4);
  assert.equal(json.stats.critiquePoints, 3);
  assert.equal(json.stats.cards, 6);
  assert.equal(json.stats.transfers, 3);
  assert.equal(json.warnings.length, 1);
  assert.match(json.warnings[0], /S2/);

  const tsv = read(dir, "交付", "卡片.tsv");
  const tsvLines = tsv.split("\n").filter((line) => line.trim().length > 0);
  assert.equal(tsvLines[0], "#separator:tab");
  assert.equal(tsvLines[2], "#columns:Front\tBack\tTags");
  const dataRows = tsvLines.slice(3);
  assert.equal(dataRows.length, 6);
  for (const row of dataRows) {
    assert.equal(row.split("\t").length, 3);
  }

  const md = read(dir, "交付", "精读笔记.md");
  assert.match(md, /论证地图/);
  assert.match(md, /批判评价/);
  assert.match(md, /可迁移清单/);
  assert.match(md, /来源核验清单/);
  assert.match(md, /尚未核验/);
});

test("同一输入两次编译，产物字节一致（确定性）", () => {
  const dir1 = example();
  const dir2 = example();
  const res1 = run("compile.mjs", [dir1]);
  const res2 = run("compile.mjs", [dir2]);
  assert.equal(res1.status, 0, res1.stderr);
  assert.equal(res2.status, 0, res2.stderr);

  for (const name of ["交付/精读笔记.md", "交付/卡片.tsv", "reading.json"]) {
    assert.equal(read(dir1, name), read(dir2, name));
  }
});

test("缺少必需字段时报错且不落盘", () => {
  const dir = example();
  const notes = read(dir, "notes.md")
    .split("\n")
    .filter((line) => !line.startsWith("\\thesis{"))
    .join("\n");
  write(dir, "notes.md", notes);

  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /thesis/);
  assert.ok(!existsSync(join(dir, "交付")));
  assert.ok(!existsSync(join(dir, "reading.json")));
});

test("步骤编号不连续时报错且不落盘", () => {
  const dir = example();
  const notes = read(dir, "notes.md").replace("\\step{P2}", "\\step{P3}");
  write(dir, "notes.md", notes);

  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /不连续|重复/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("批判评价不足两条、或条目缺少理由时报错且不落盘", () => {
  // 场景一：只保留一条 \point。
  const dirA = example();
  const points = read(dirA, "notes.md")
    .split("\n")
    .filter((line) => !line.startsWith("\\point{"));
  const firstPoint = read(dirA, "notes.md")
    .split("\n")
    .find((line) => line.startsWith("\\point{"));
  write(dirA, "notes.md", [...points, firstPoint].join("\n"));
  const resA = run("compile.mjs", [dirA]);
  assert.equal(resA.status, 1);
  assert.match(resA.stderr, /至少需要 2 条/);
  assert.ok(!existsSync(join(dirA, "交付")));

  // 场景二：评价存在但理由留空。
  const dirB = example();
  const notesB = read(dirB, "notes.md").replace(
    /\\point\{[^}]*\}\{[^}]*\}\{[^}]*\}/,
    "\\point{评价}{}{反驳}",
  );
  write(dirB, "notes.md", notesB);
  const resB = run("compile.mjs", [dirB]);
  assert.equal(resB.status, 1);
  assert.match(resB.stderr, /缺少理由/);
  assert.ok(!existsSync(join(dirB, "交付")));
});

test("悬空依据标记报错；not_found 来源不得作为依据", () => {
  // 场景一：台账中不存在的 S 号。
  const dirA = example();
  const notesA = read(dirA, "notes.md").split("[S2@第3讲]").join("[S9@第3讲]");
  write(dirA, "notes.md", notesA);
  const resA = run("compile.mjs", [dirA]);
  assert.equal(resA.status, 1);
  assert.match(resA.stderr, /不存在/);
  assert.ok(!existsSync(join(dirA, "交付")));

  // 场景二：status 为 not_found 的来源被正文引用。
  const dirB = example();
  const sourcesB = read(dirB, "sources.md").replace("| unverified |", "| not_found |");
  write(dirB, "sources.md", sourcesB);
  const resB = run("compile.mjs", [dirB]);
  assert.equal(resB.status, 1);
  assert.match(resB.stderr, /not_found/);
  assert.ok(!existsSync(join(dirB, "交付")));
});

test("卡片不足四张时报错且不落盘", () => {
  const dir = example();
  const cardLines = read(dir, "notes.md")
    .split("\n")
    .filter((line) => line.startsWith("\\card{"))
    .slice(0, 3);
  const kept = read(dir, "notes.md")
    .split("\n")
    .filter((line) => !line.startsWith("\\card{"));
  write(dir, "notes.md", [...kept, ...cardLines].join("\n"));

  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /至少需要 4 张/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("域逻辑单测：台账枚举、依据标记、TSV 渲染与 CLI 退出码", () => {
  const sourcesText = read(example(), "sources.md");

  // 台账 kind 非法。
  assert.throws(() => parseSources(sourcesText.replace("| journal |", "| nope |")), /kind 非法/);
  // 台账 status 非法。
  assert.throws(
    () => parseSources(sourcesText.replace("| verified |", "| maybe |")),
    /status 非法/,
  );
  // 台账列数错误。
  assert.throws(
    () => parseSources("| S1 | journal | 题名 |\n"),
    /字段数/,
  );

  // 依据标记解析。
  const refs = extractRefs("[S1@第七条][S3@第2页]");
  assert.equal(refs.length, 2);
  assert.deepEqual(refs[0], { id: "S1", locator: "第七条" });
  assert.deepEqual(refs[1], { id: "S3", locator: "第2页" });

  // 示例笔记通过校验，unverified 进入警告。
  const note = parseNotes(read(example(), "notes.md"));
  const sources = parseSources(sourcesText);
  const warnings = validate(note, sources);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /S2/);

  // TSV 渲染：三列、标签以技能名开头。
  const tsv = renderTsv(
    [
      { front: "问题一", back: "答案一" },
      { front: "问题二", back: "答案二" },
    ],
    "article",
  );
  const rows = tsv.trim().split("\n").slice(3);
  assert.equal(rows.length, 2);
  for (const row of rows) {
    const cells = row.split("\t");
    assert.equal(cells.length, 3);
    assert.match(cells[2], /^eaue-read /);
  }

  // CLI 退出码：--help 为 0；缺参与路径不存在为 2。
  const help = run("compile.mjs", ["--help"]);
  assert.equal(help.status, 0);
  const missing = run("compile.mjs", []);
  assert.equal(missing.status, 2);
  const badPath = run("compile.mjs", ["/nonexistent/eaue-read-path-xyz"]);
  assert.equal(badPath.status, 2);
});
