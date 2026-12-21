import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import assert from "node:assert/strict";
import { example, makePost, compilePost, run, read, BASE_LEDGER } from "./helpers.mjs";

test("示例端到端编译成功：交付文件齐全，段落与来源清单完整", () => {
  const dir = example();
  const result = run([dir]);
  assert.equal(result.status, 0, result.stderr);

  const mdPath = `${dir}/交付/普法稿.md`;
  const jsonPath = `${dir}/post.json`;
  assert.ok(existsSync(mdPath), "普法稿.md 应已生成");
  assert.ok(existsSync(jsonPath), "post.json 应已生成");

  const md = read(dir, "交付", "普法稿.md");
  for (const section of ["备选标题", "导语", "背景", "争点分析", "要点速记", "风险提示", "信息局限", "免责声明", "标签", "来源与核验清单"]) {
    assert.ok(md.includes(`## ${section}`), `缺少段落：${section}`);
  }
  assert.ok(md.includes("AI 生成图片有没有著作权？"));
  assert.ok(md.includes("用 AI 画图，版权归谁？"));
  assert.ok(md.includes("一张 AI 图背后的著作权问题"));
  assert.ok(md.includes("未核验来源提示"));

  const json = JSON.parse(readFileSync(jsonPath, "utf8"));
  assert.equal(json.alts.length, 2);
  assert.equal(json.issues.length, 3);
  assert.equal(json.platform, "微信公众号");
  assert.equal(json.audience, "社会公众");
  assert.deepEqual(json.unverified, ["S3"]);
  assert.equal(json.citations.length, 3);
  assert.ok(json.wordCount >= 960 && json.wordCount <= 1440);
});

test("平台分支：小红书且标签充足时编译通过", () => {
  const post = makePost({ platform: "小红书", hashtags: ["著作权", "AI", "法律科普", "知识产权"] });
  const { dir, result } = compilePost(post);
  assert.equal(result.status, 0, result.stderr);
  const json = JSON.parse(readFileSync(`${dir}/post.json`, "utf8"));
  assert.equal(json.platform, "小红书");
  assert.equal(json.hashtags.length, 4);
});

test("平台分支：小红书标签不足 3 个时失败", () => {
  const post = makePost({ platform: "小红书", hashtags: ["著作权", "AI"] });
  const { result } = compilePost(post);
  assert.equal(result.status, 1);
  assert.ok(result.stderr.includes("标签至少 3 个"), result.stderr);
});

test("确定性：同一输入两次编译产物字节一致", () => {
  const post = makePost();
  const first = compilePost(post);
  const second = compilePost(post);
  const md1 = readFileSync(`${first.dir}/交付/普法稿.md`, "utf8");
  const md2 = readFileSync(`${second.dir}/交付/普法稿.md`, "utf8");
  const j1 = readFileSync(`${first.dir}/post.json`, "utf8");
  const j2 = readFileSync(`${second.dir}/post.json`, "utf8");
  assert.equal(md2, md1);
  assert.equal(j2, j1);
});

test("CLI 退出码：--help 退出 0，缺参数与路径错误退出 2", () => {
  const help = run(["--help"]);
  assert.equal(help.status, 0);
  assert.ok(help.stdout.includes("用法"));

  const missing = run([]);
  assert.equal(missing.status, 2);
  assert.ok(missing.stderr.includes("缺少任务目录"));

  const nope = run(["/no/such/directory/eaue-post-test"]);
  assert.equal(nope.status, 2);
  assert.ok(nope.stderr.includes("任务目录不存在"));
});

test("校验失败时不落盘：旧交付残留被清空", () => {
  const dir = example();
  // 先制造旧交付残留
  mkdirSync(join(dir, "交付"), { recursive: true });
  writeFileSync(join(dir, "交付", "旧稿.md"), "残留", "utf8");

  const bad = makePost({ title: "" });
  writeFileSync(join(dir, "post.md"), bad, "utf8");
  const result = run([dir]);
  assert.equal(result.status, 1);
  assert.ok(!existsSync(join(dir, "交付", "旧稿.md")), "旧交付应被清空");
  assert.ok(!existsSync(join(dir, "交付", "普法稿.md")), "失败时不得写出新交付");
});
