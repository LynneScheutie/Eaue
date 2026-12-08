import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { makeSample } from "../scripts/sampling.mjs";

const script = fileURLToPath(new URL("../scripts/stage.mjs", import.meta.url));
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: "utf8" });
const put = (root, file, value) => writeFileSync(join(root, file), JSON.stringify(value));

function output(result) {
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
}

function workspace(t) {
  const root = mkdtempSync(join(tmpdir(), "eaue-context-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  put(root, "request.json", { topic: "合成测试", words: 800 });
  const create = () => {
    const result = run("init", root, join(root, "request.json"));
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trim();
  };
  return { create };
}

test("chapter views and checkpoints stay inside the task even after resuming", (t) => {
  const { create } = workspace(t);
  const first = create();
  const second = create();
  assert.notEqual(first, second);
  put(second, "foreign.json", { confidential: "其他任务内容" });
  symlinkSync(join(second, "foreign.json"), join(first, "shortcut.json"));
  put(first, "brief.json", { title: "合成测试", question: "如何验证？", thesis: "保持边界。",
    terms: { 边界: "工作范围", 其他词条: "其他章节内部释义" }, sections: [
      { heading: "第一章", purpose: "检查第一章", words: 400, terms: ["边界"] },
      { heading: "第二章", purpose: "其他章节内部信息", words: 400 },
    ] });
  const brief = output(run("brief", first, "brief.json", "0"));
  assert.equal(brief.chapter.heading, "第一章");
  assert.deepEqual(brief.terms, { 边界: "工作范围" });
  assert.doesNotMatch(JSON.stringify(brief), /其他章节/u);
  assert.match(run("brief", first, "shortcut.json", "0").stderr, /任务目录外/u);
  put(first, "draft.json", { sections: [{ paragraphs: [["测试正文"]] }] });
  put(first, "edits.json", [{ section: 0, paragraph: 0, fragment: 0, text: "修订正文" }]);
  symlinkSync(second, join(first, "shared"));
  assert.match(run("apply", first, "draft.json", "edits.json", "shared/output.json").stderr, /任务目录外/u);
  assert.equal(run("apply", first, "draft.json", "edits.json", "revised.json").status, 0);
  assert.equal(output(run("prose", first, "revised.json", "0")).items[0].target.fragments[0].text, "修订正文");
  put(first, "next.json", { next: "审查第一章", files: ["brief.json"], full_draft: "多余字段" });
  const save = run("checkpoint", first, "revise", "next.json");
  assert.equal(save.status, 0, save.stderr);
  const resumed = output(run("resume", first));
  assert.equal(resumed.stage, "revise");
  assert.deepEqual(resumed.files, ["brief.json"]);
  assert.doesNotMatch(JSON.stringify(resumed), /多余字段/u);
  assert.equal(output(run("resume", second)).stage, "plan");
});

test("chapter evidence excludes candidates, stale records and other chapters", (t) => {
  const { create } = workspace(t);
  const root = create();
  const proof = { status: "pass", evidence: "合成核对资料", finding: "合成发现" };
  const sources = [1, 2, 3].map((n) => ({ id: "S" + n, title: "合成来源" + n, authors: "测试作者", local_file: "私人路径" }));
  put(root, "sources.json", sources);
  const digests = output(run("source-digests", root, "sources.json"));
  const audits = { sources: {
    S1: { identity: proof, edition: proof, source_sha256: digests.S1 },
    S2: { identity: proof, edition: proof, source_sha256: digests.S2 },
    S3: { identity: proof, edition: { ...proof, status: "pending" }, source_sha256: digests.S3 },
  }, pinpoints: sources.map((source, i) => ({ ...proof, claim: "合成命题", source: source.id,
    locator: "第1页", relation: "support", section: i === 1 ? 1 : 0 })) };
  put(root, "audit.json", audits);
  const status = () => output(run("source-status", root, "sources.json", "audit.json"));
  assert.deepEqual(status(), { reusable: ["S1", "S2"], pending: ["S3"] });
  const chapter = () => output(run("evidence", root, "sources.json", "audit.json", "0"));
  assert.deepEqual(chapter().items.map((item) => item.source), ["S1"]);
  assert.equal(chapter().withheld, 1);
  assert.doesNotMatch(JSON.stringify(chapter()), /私人路径|来源2|来源3/u);
  sources[0].edition = "第2版";
  put(root, "sources.json", sources);
  assert.deepEqual(status(), { reusable: ["S2"], pending: ["S1", "S3"] });
  assert.equal(chapter().withheld, 2);
  assert.equal(chapter().items.length, 0);
});

test("prose pagination and sampled edits hide evidence and keep nearby text read-only", (t) => {
  const { create } = workspace(t);
  const root = create();
  const draft = { title: "合成标题", sections: [
    { heading: "第一章", paragraphs: Array.from({ length: 10 }, (_, i) => [
      "合成段落" + i, { type: "quote", text: "引用内容", evidence: ["隐藏证据"] },
    ]) },
    { heading: "第二章", paragraphs: [["隐藏另一章"]] },
  ] };
  put(root, "draft.json", draft);
  const prose = (...args) => output(run("prose", root, "draft.json", "0", ...args));
  const first = prose("--limit", "1");
  assert.equal(first.nextOffset, 1);
  assert.equal(prose("--offset", "1", "--limit", "1").items[0].target.paragraph, 1);
  assert.doesNotMatch(JSON.stringify(first), /隐藏证据|隐藏另一章/u);
  assert.equal(first.items[0].target.fragments[1].editable, false);
  assert.match(run("prose", root, "draft.json", "0", "--max-chars", "25").stderr, /预算/u);
  const plan = makeSample(draft, 0);
  put(root, "plan.json", plan);
  const sample = prose("--plan", "plan.json");
  assert.deepEqual(sample.items.map((item) => item.target.paragraph),
    plan.paragraphs.filter((item) => item.section === 0).map((item) => item.paragraph));
  assert.ok(sample.items.flatMap((item) => item.context).every((row) => row.fragments.every((f) => !f.editable)));
  const { context, ...compact } = prose("--plan", "plan.json", "--compact");
  assert.equal(new Set(context.map((row) => row.paragraph)).size, context.length);
  const rows = new Map(context.map((row) => [row.paragraph, row]));
  assert.deepEqual({ ...compact, items: compact.items.map((item) => ({
    ...item, context: item.context.map((paragraph) => rows.get(paragraph)),
  })) }, sample);
  draft.sections[0].paragraphs[0][0] = "原稿变更";
  put(root, "draft.json", draft);
  assert.match(run("prose", root, "draft.json", "0", "--plan", "plan.json").stderr, /不一致/u);
});

test("a tex draft paginates and accepts prose patches without touching citations", (t) => {
  const root = mkdtempSync(join(tmpdir(), "eaue-tex-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  put(root, "request.json", { topic: "合成测试", words: 800 });
  const created = run("init", root, join(root, "request.json"));
  assert.equal(created.status, 0, created.stderr);
  const task = created.stdout.trim();
  const body = [
    "\\title{合成用例}",
    "\\begin{abstract}",
    "摘".repeat(200),
    "\\end{abstract}",
    "\\kw{甲、乙、丙}",
    "\\section{第一章}",
    "",
    "第一段是普通散文。",
    "",
    "\\claim{第二段需要引注。}\\src{S1@第3页}",
    "",
    "\\claim{第三段是推论。}\\pre{C1}",
  ].join("\n");
  writeFileSync(join(task, "paper.tex"), body);

  const view = output(run("prose", task, "paper.tex", "0"));
  assert.equal(view.heading, "第一章");
  assert.equal(view.count, 3);
  assert.equal(view.items[0].target.fragments[0].text, "第一段是普通散文。");
  assert.equal(view.items[1].target.fragments[0].text, "第二段需要引注。");
  assert.equal(view.items[1].target.fragments[0].editable, true);

  // Rewriting prose is allowed; rewriting the citation is not.
  put(task, "good.json", [{ section: 0, paragraph: 0, fragment: 0, text: "第一段改写后的散文。" }]);
  const good = run("apply", task, "paper.tex", "good.json", "revised.tex");
  assert.equal(good.status, 0, good.stderr);
  const revised = readFileSync(join(task, "revised.tex"), "utf8");
  assert.match(revised, /第一段改写后的散文。/u);
  assert.match(revised, /\\claim\{第二段需要引注。\}\\src\{S1@第3页\}/u);

  // The sentence may be rewritten, but a patch may never smuggle a citation command in.
  put(task, "bad.json", [{ section: 0, paragraph: 1, fragment: 0, text: "第二段被改写的引注。\\src{S2@第9页}" }]);
  assert.match(run("apply", task, "paper.tex", "bad.json", "bad.tex").stderr, /引注只能改台账/u);
});
