import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { example, read, readTalk, run, temp, write } from "./helpers.mjs";

test("--help 打印用法并退出 0", () => {
  const r = run(["--help"]);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /compile\.mjs/);
  assert.match(r.stdout, /任务目录/);
});

test("缺少任务目录参数时退出 2", () => {
  const r = run([]);
  assert.equal(r.status, 2, r.stderr);
  assert.match(r.stderr, /用法/);
});

test("任务目录不存在时退出 2", () => {
  const r = run([join(temp(), "no-such-dir")]);
  assert.equal(r.status, 2, r.stderr);
  assert.match(r.stderr, /任务目录不存在/);
});

test("示例任务端到端编译成功，交付物齐全且内容正确", () => {
  const dir = example();
  const r = run([dir]);
  assert.equal(r.status, 0, r.stderr + r.stdout);

  const mdPath = join(dir, "交付", "汇报大纲.md");
  const scriptPath = join(dir, "交付", "讲稿.md");
  const jsonPath = join(dir, "talk.json");
  assert.ok(existsSync(mdPath), "汇报大纲.md 已生成");
  assert.ok(existsSync(scriptPath), "讲稿.md 已生成");
  assert.ok(existsSync(jsonPath), "talk.json 已生成");

  const scriptMd = read(dir, "交付", "讲稿.md");
  assert.match(scriptMd, /\[S1 00:00–01:00\]/);
  assert.match(scriptMd, /\[S5 06:30–08:00\]/);
  for (const id of ["S1", "S2", "S3", "S4", "S5"]) assert.match(scriptMd, new RegExp(id));

  const outline = read(dir, "交付", "汇报大纲.md");
  for (const id of ["S1", "S2", "S3", "S4", "S5"]) assert.match(outline, new RegExp(id));
  assert.match(outline, /时间分配/);
  assert.match(outline, /预判问答/);
  assert.match(outline, /彩排清单/);

  const json = JSON.parse(read(dir, "talk.json"));
  assert.equal(json.scene, "课堂展示");
  assert.equal(json.minutes, 8);
  assert.equal(json.slides.length, 5);
  assert.equal(json.qas.length, 3);
  assert.equal(json.rehearsal.length, 4);
  assert.equal(json.scripts.length, 5);
  assert.deepEqual(json.unverified, ["S3", "S4", "S5"]);
  assert.ok(json.wordCount > 1700);
});

test("同一输入两次编译产物字节一致（确定性）", () => {
  const dirA = example();
  const dirB = example();
  const ra = run([dirA]);
  const rb = run([dirB]);
  assert.equal(ra.status, 0, ra.stderr);
  assert.equal(rb.status, 0, rb.stderr);
  for (const name of ["交付/汇报大纲.md", "交付/讲稿.md", "talk.json"]) {
    assert.equal(read(dirA, name), read(dirB, name), `${name} 两次编译一致`);
  }
});

test("幻灯片编号跳号时退出 1 且不落盘", () => {
  const dir = example();
  write(dir, "talk.md", readTalk(dir).replace("\\slide{S2}", "\\slide{S3}"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /S 编号/);
  assert.ok(!existsSync(join(dir, "交付")));
  assert.ok(!existsSync(join(dir, "talk.json")));
});

test("幻灯片缺少对应讲稿时退出 1", () => {
  const dir = example();
  const text = readTalk(dir)
    .split(/\r?\n/)
    .filter((line) => !line.startsWith("\\script{S3}"))
    .join("\n");
  write(dir, "talk.md", text);
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /缺少对应的 \\script 讲稿/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("讲稿引用不存在的幻灯片时退出 1", () => {
  const dir = example();
  write(dir, "talk.md", `${readTalk(dir)}\n\\script{S9}{多余讲稿。}`);
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /S9 不存在/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("幻灯片分钟之和超出目标时长 ±10% 时退出 1", () => {
  const dir = example();
  const text = readTalk(dir).replace(
    /(\\slide\{S1\}\{[^}]*\}\{[^}]*\}\{[^}]*\})\{1\}/,
    "$1{5}"
  );
  write(dir, "talk.md", text);
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /±10%/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("时间分配合计不等于目标时长时退出 1", () => {
  const dir = example();
  write(dir, "talk.md", readTalk(dir).replace("\\timecheck{1}{4.5}{1}{1.5}", "\\timecheck{1}{4.5}{1}{2}"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /不等于目标时长/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("幻灯片要点为空时退出 1", () => {
  const dir = example();
  write(
    dir,
    "talk.md",
    readTalk(dir).replace("{复制行为本身；使用性质；市场影响；三要素综合判断}", "{}")
  );
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /要点为空/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("讲稿正文为空时退出 1", () => {
  const dir = example();
  write(dir, "talk.md", readTalk(dir).replace(/^(\\script\{S1\})\{[^}]*\}/m, "$1{}"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /讲稿正文为空/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("讲稿字数与时长偏差超过 30% 时退出 1", () => {
  const dir = example();
  const text = readTalk(dir)
    .split(/\r?\n/)
    .map((line) => line.replace(/^(\\script\{S\d+\})\{[^}]*\}/, "$1{短讲稿。}"))
    .join("\n");
  write(dir, "talk.md", text);
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /偏差超过/);
  assert.match(r.stderr, /计字/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("预判问答不足 3 条时退出 1", () => {
  const dir = example();
  const text = readTalk(dir)
    .split(/\r?\n/)
    .filter((line) => !line.startsWith("\\qa{Q2}") && !line.startsWith("\\qa{Q3}"))
    .join("\n");
  write(dir, "talk.md", text);
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /至少 3 条/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("彩排清单不足 3 条时退出 1", () => {
  const dir = example();
  const text = readTalk(dir)
    .split(/\r?\n/)
    .filter(
      (line) => !line.startsWith("\\rehearsal{R2}") && !line.startsWith("\\rehearsal{R3}") && !line.startsWith("\\rehearsal{R4}")
    )
    .join("\n");
  write(dir, "talk.md", text);
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /至少 3 条/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("问答回应要点缺少依据标记或待核验标注时退出 1", () => {
  const dir = example();
  write(
    dir,
    "talk.md",
    readTalk(dir).replace(
      /\\qa\{Q3\}\{[^}]*\}\{[^}]*\}/,
      "\\qa{Q3}{未经许可爬取公开作品训练，责任如何评价？}{公开可访问的作品可以自由使用。}"
    )
  );
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /依据标记/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("正文引用台账中不存在的来源时退出 1", () => {
  const dir = example();
  write(dir, "talk.md", readTalk(dir).replace("[S1@第二十四条]", "[S9@第二十四条]"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /S9 不在/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("not_found 来源被当依据引用时退出 1", () => {
  const dir = example();
  write(dir, "sources.md", read(dir, "sources.md").replace("| verified |", "| not_found |"));
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /not_found/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("台账列数非法时退出 1", () => {
  const dir = example();
  write(
    dir,
    "sources.md",
    [
      "| id | kind | title | creator | date | container | locator | url | status |",
      "|---|---|---|---|---|---|---|---|---|",
      "| S1 | statute | 某法 | 全国人大 | 2020 | 数据库 | 第二条 |  | verified |",
    ].join("\n")
  );
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /表头/);
  assert.ok(!existsSync(join(dir, "交付")));
});

test("缺少 talk.md 工作件时退出 1", () => {
  const dir = temp();
  const r = run([dir]);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /talk\.md/);
});
