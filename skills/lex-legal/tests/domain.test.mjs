import assert from "node:assert/strict";
import { join } from "node:path";
import test from "node:test";
import { compileTask, countEnglishWords, normalize } from "../scripts/core.mjs";
import { example, existsSync, read, run, temp, write } from "./helpers.mjs";

test("英文词数统计：字母序列计数，撇号保留，数字、标点与中文不计入", () => {
  assert.equal(countEnglishWords("The buyer shall pay thirty (30) days' notice."), 7);
  assert.equal(countEnglishWords("party's consideration don't"), 3);
  assert.equal(countEnglishWords("保密信息 confidential information 123"), 2);
  assert.equal(countEnglishWords(""), 0);
  assert.equal(countEnglishWords("123,456 元"), 0);
});

test("归一化：去除空白换行、剔除全半角标点、英文小写后子串匹配", () => {
  assert.equal(normalize("Confidential Information"), "confidentialinformation");
  assert.equal(normalize("第一条 保密信息，包括……"), "第一条保密信息包括");
  const text = normalize("The Receiving Party shall keep all Confidential Information confidential.");
  assert.ok(text.includes(normalize("Receiving Party shall keep")));
  assert.ok(text.includes(normalize("  confidential information ")));
  assert.equal(normalize("（a）b-c"), "abc");
});

test("同一术语译名一致时通过，出现两种译名时报错并指出术语", () => {
  const dir = example();
  const result = compileTask(dir);
  const groups = new Map();
  for (const t of result.terms) {
    const key = normalize(t.english);
    if (!groups.has(key)) groups.set(key, new Set());
    groups.get(key).add(normalize(t.translation));
  }
  for (const set of groups.values()) assert.equal(set.size, 1);

  const dirConflict = example();
  write(
    dirConflict,
    "notes.md",
    read(dirConflict, "notes.md") +
      "\n\\term{T8}{confidential information}{机密资料}{重复登记的同一术语。}{与 T1 译名冲突。}\n",
  );
  assert.throws(() => compileTask(dirConflict), /confidential information/);
  assert.throws(() => compileTask(dirConflict), /译名/);
});

test("卡片单元格含 Tab 或换行时退出 1 且不落盘", () => {
  const dir = example();
  write(dir, "notes.md", read(dir, "notes.md") + "\n\\card{问\t答}{背面答案}\n");
  const res = run("compile.mjs", [dir]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /Tab/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("台账枚举非法：kind 或 status 不在取值内时报错", () => {
  const dir = temp();
  write(dir, "notes.md", read(example(), "notes.md"));
  write(dir, "text.md", read(example(), "text.md"));
  write(
    dir,
    "sources.md",
    "## 来源\n\n| id | kind | title | creator | date | container | locator | url | status | note |\n|---|---|---|---|---|---|---|---|---|---|\n| S1 | unknown | 示例 |  |  |  |  |  | verified |  |\n",
  );
  const resKind = run("compile.mjs", [dir]);
  assert.equal(resKind.status, 1);
  assert.match(resKind.stderr, /来源类型非法/);

  const dirStatus = temp();
  write(dirStatus, "notes.md", read(example(), "notes.md"));
  write(dirStatus, "text.md", read(example(), "text.md"));
  write(
    dirStatus,
    "sources.md",
    "## 来源\n\n| id | kind | title | creator | date | container | locator | url | status | note |\n|---|---|---|---|---|---|---|---|---|---|\n| S1 | statute | 示例 |  |  |  |  |  | maybe |  |\n",
  );
  const resStatus = run("compile.mjs", [dirStatus]);
  assert.equal(resStatus.status, 1);
  assert.match(resStatus.stderr, /核验状态非法/);
});

test("示例编译结果计数与依据标记一致", () => {
  const dir = example();
  const result = compileTask(dir);
  assert.equal(result.mode, "analyze");
  assert.equal(result.counts.sentences, 3);
  assert.equal(result.counts.terms, 7);
  assert.equal(result.counts.cards, 5);
  assert.equal(result.citations.length, 4);
  assert.ok(result.sourceList.length >= 2);
  for (const c of result.citations) {
    assert.ok(c.locator.length > 0);
    assert.notEqual(c.record.status, "not_found");
  }
});
