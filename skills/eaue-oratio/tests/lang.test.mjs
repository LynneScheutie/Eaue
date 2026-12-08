import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { compileTask, countText } from "../scripts/core.mjs";
import { readDocxText } from "../scripts/docx-text.mjs";
import { run, task, temp, write } from "./helpers.mjs";

const EN = `@title The Quiet Skill
@language en
@genre 其他
@minutes 2

# Opening
Public speaking is mostly an editing problem. You cut until one sentence remains.
That sentence is the talk.
`;

const JA = `@title 静かな技術
@language ja
@genre 其他

# 導入
人前で話すことは、ほとんど編集の問題だ。一文が残るまで削る。
`;

const KO = `@title 조용한 기술
@language ko
@genre 其他

# 도입
사람들 앞에서 말하는 것은 대부분 편집의 문제다. 한 문장이 남을 때까지 덜어낸다.
`;

test("计数覆盖汉字、假名、韩文音节、英文词与数字", () => {
  assert.equal(countText("静かな技術"), 5);
  assert.equal(countText("조용한 기술"), 5);
  assert.equal(countText("hello world"), 2);
  assert.equal(countText("中文 English 混排"), 5);
  assert.equal(countText("2026 年"), 5);
});

test("英文稿按词计、用英文语速", () => {
  const dir = task({ "article.txt": EN });
  const result = compileTask(dir);
  assert.equal(result.language, "en");
  assert.equal(result.unit, "words");
  assert.equal(result.stats.pace, 140);
  assert.equal(result.stats.chars, countText("Public speaking is mostly an editing problem. You cut until one sentence remains. That sentence is the talk."));
  assert.ok(result.stats.minutes > 0);
});

test("日文与韩文按字符计", () => {
  const ja = compileTask(task({ "article.txt": JA }));
  assert.equal(ja.unit, "字");
  assert.equal(ja.stats.pace, 300);
  assert.equal(ja.stats.chars, countText("人前で話すことは、ほとんど編集の問題だ。一文が残るまで削る。"));

  const ko = compileTask(task({ "article.txt": KO }));
  assert.equal(ko.stats.pace, 280);
  assert.equal(ko.stats.chars, countText("사람들 앞에서 말하는 것은 대부분 편집의 문제다. 한 문장이 남을 때까지 덜어낸다."));
});

test("未标注或未知语言回落中文", () => {
  const result = compileTask(task({ "article.txt": EN.replace("@language en", "@language xx") }));
  assert.equal(result.language, "zh");
  assert.equal(result.unit, "字");
});

test("英文稿可导出 Word，正文与标题一致", async () => {
  const dir = task({
    "article.txt": EN,
    "job.json": JSON.stringify({
      title: "The Quiet Skill", genre: "其他", author: "Lin", words: 18, minutes: 2,
      options: { cue_card: false, slides_outline: false, large_print: false }, status: "final",
    }),
  });
  const out = join(temp(), "delivery");
  const result = run("export.mjs", [dir, out]);
  assert.equal(result.status, 0, result.stderr);
  const word = readFileSync(join(out, "The Quiet Skill.docx"));
  const text = await readDocxText(word);
  assert.ok(text.paragraphs.includes("The Quiet Skill"));
  assert.ok(text.paragraphs.includes("Lin"));
});