import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { readDocxText } from "../scripts/docx-text.mjs";
import { example, run, temp, write } from "./helpers.mjs";

const sorted = (dir) => readdirSync(dir).sort();

test("导出必交 Markdown 与 Word，按选项加提词卡", async () => {
  const dir = example();
  const out = join(temp(), "delivery");
  const result = run("export.mjs", [dir, out]);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(sorted(out), ["提词卡.md", "文章原文.md", "把复杂讲简单.docx"].sort());

  const markdown = readFileSync(join(out, "文章原文.md"), "utf8");
  assert.match(markdown, /^# 把复杂讲简单/mu);
  assert.match(markdown, /^## 注释$/mu);
  assert.match(markdown, /\[\^1\]/u);
  assert.match(markdown, /学术表达与口头汇报/u);

  const word = readFileSync(join(out, "把复杂讲简单.docx"));
  const text = await readDocxText(word);
  assert.ok(text.paragraphs.includes("把复杂讲简单"));
  assert.ok(text.paragraphs.includes("林知远"));
  assert.ok(text.paragraphs.some((line) => line.startsWith("［1］")));
  assert.ok(text.paragraphs.some((line) => line.includes("00:18:40")));
});

test("slides_outline 选项生成幻灯片大纲", () => {
  const dir = example();
  const job = JSON.parse(readFileSync(join(dir, "job.json"), "utf8"));
  job.options.slides_outline = true;
  write(dir, "job.json", JSON.stringify(job));
  const out = join(temp(), "delivery");
  const result = run("export.mjs", [dir, out]);
  assert.equal(result.status, 0, result.stderr);
  assert.ok(sorted(out).includes("幻灯片大纲.md"));
});

test("未定稿、重复目录和坏参数都拒绝导出", () => {
  const dir = example();
  const job = JSON.parse(readFileSync(join(dir, "job.json"), "utf8"));
  job.status = "draft";
  write(dir, "job.json", JSON.stringify(job));
  const draftOut = join(temp(), "delivery");
  const draft = run("export.mjs", [dir, draftOut]);
  assert.equal(draft.status, 1);
  assert.match(draft.stderr, /status 须为 final/u);

  job.status = "final";
  write(dir, "job.json", JSON.stringify(job));
  const out = join(temp(), "delivery");
  assert.equal(run("export.mjs", [dir, out]).status, 0);
  const again = run("export.mjs", [dir, out]);
  assert.equal(again.status, 1);
  assert.match(again.stderr, /已存在/u);

  const unknown = run("export.mjs", [dir, join(temp(), "x"), "--bogus"]);
  assert.equal(unknown.status, 1);
  assert.match(unknown.stderr, /未知参数/u);
});

test("大字朗读版可导出", () => {
  const dir = example();
  const out = join(temp(), "large");
  const result = run("export.mjs", [dir, out, "--large-print"]);
  assert.equal(result.status, 0, result.stderr);
  assert.ok(sorted(out).includes("把复杂讲简单.docx"));
});