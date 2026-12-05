import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { applyProsePatch, chooseTopic, hash, makeSample } from "../scripts/sampling.mjs";
import { validateRequest, verifyAudit } from "../scripts/workflow.mjs";
import { readPaper } from "../scripts/evidence.mjs";
import { readDocxText } from "../scripts/docx-text.mjs";
import { OOXMLZip } from "../vendor/docx.mjs";
import { submissionFilename } from "../scripts/paper-snapshot.mjs";

const script = fileURLToPath(new URL("../scripts/workflow.mjs", import.meta.url));
const sentence = "这个段落用于检查软件流程。";
const fixture = () => ({
  title: "合成用例", subtitle: "软件验证", abstract: sentence.repeat(20),
  keywords: ["测试", "文献", "抽样"], research_question: "怎样测试流程？", thesis: "流程可以核对。",
  state: "review", sources: [], search_log: [], limitations: ["未发现可核实的外部反证"],
  sections: [{ heading: "测试正文", paragraphs: Array.from({ length: 5 }, () => [sentence]) }],
});

test("input gate, exactly twenty distinct candidates and reproducible SHA-256 sampling", () => {
  assert.throws(() => validateRequest({ topic: "合成用例" }), /字数/u);
  assert.throws(() => validateRequest({ words: 100 }), /题目/u);
  const topics = Array.from({ length: 20 }, (_, i) => "候选" + i);
  assert.ok(topics.includes(chooseTopic(topics)));
  assert.throws(() => chooseTopic(topics.slice(1)), /20/u);
  const paper = fixture();
  const sample = makeSample(paper, 697);
  assert.equal(sample.paragraphs.length, 2);
  assert.equal(sample.newSeed, hash(sample.shuffledTitle));
  assert.deepEqual(makeSample(paper, 697), sample);
  assert.equal(new Set(sample.paragraphs.map(({ number }) => number)).size, 2);
  // This fixture uses the hashed seed for paragraph selection.
  assert.deepEqual(sample.paragraphs.map(({ number }) => number), [1, 5]);
});

test("language changes cannot edit quotes, numbers, sources or unselected text", () => {
  const paper = fixture();
  const sample = makeSample(paper, 697);
  const paragraph = sample.paragraphs[0].paragraph;
  const patch = { section: 0, paragraph, fragment: 0, text: "此段用于检查软件。" };
  assert.equal(applyProsePatch(paper, [patch], sample).sections[0].paragraphs[paragraph][0], patch.text);
  const excluded = [0, 1, 2, 3, 4].find((i) => !sample.paragraphs.some((p) => p.paragraph === i));
  assert.throws(() => applyProsePatch(paper, [{ ...patch, paragraph: excluded }], sample), /越界/u);
  paper.sections[0].paragraphs[paragraph] = ["原文为“原词”。有20条结论。", { type: "quote", text: "逐字引文" }];
  assert.throws(() => applyProsePatch(paper, [{ ...patch, text: "原文为“新词”。有20条结论。" }]), /发生变化/u);
  assert.throws(() => applyProsePatch(paper, [{ ...patch, text: "原文为“原词”。有21条结论。" }]), /发生变化/u);
  assert.throws(() => applyProsePatch(paper, [{ ...patch, fragment: 1 }]), /直接引文/u);
  assert.throws(() => applyProsePatch(paper, [patch], sample), /正文已变更/u);
});

test("three records are required and a social post needs a separate outcome source", () => {
  const row = { status: "pass", evidence: "测试依据", finding: "测试结论" };
  const social = { source: { id: "S1", news: { channel: "public_account" } }, locator: "原帖第2段", relation: "support" };
  const primary = { source: { id: "S2", access: "fulltext" }, locator: "结果第3项", relation: "support" };
  const paper = { claims: new Map([["C1", { id: "C1", evidence: [social, primary] }]]) };
  const audit = { sources: { S1: { identity: row }, S2: { identity: row, edition: row } },
    pinpoints: [{ claim: "C1", source: "S1", locator: social.locator, relation: "support", ...row },
      { claim: "C1", source: "S2", locator: primary.locator, relation: "support", ...row }] };
  assert.throws(() => verifyAudit(paper, audit), /第二轮/u);
  audit.sources.S1.edition = row;
  assert.throws(() => verifyAudit(paper, audit), /独立原始结局/u);
  audit.pinpoints[0].outcome = { source: "S2", locator: primary.locator, result: "测试事件完成" };
  assert.doesNotThrow(() => verifyAudit(paper, audit));
});

test("synthetic delivery writes Word, seeds and only selected attachments", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "eaue-fixture-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const paper = fixture();
  paper.target_words = readPaper(paper).bodyCount;
  const put = (file, value) => writeFileSync(join(dir, file), JSON.stringify(value));
  const snapshot = "fixture.json";
  put(snapshot, paper);
  put("plan.json", makeSample(paper, 697));
  put("audit.json", { paper_sha256: hash(readFileSync(join(dir, snapshot), "utf8")), sources: {}, pinpoints: [] });
  const job = { topic: paper.title, words: paper.target_words, title: paper.title + "——" + paper.subtitle,
    ppt: false, html: false, audit: "audit.json", rounds: [{ snapshot, plan: "plan.json" }] };
  const exportTo = (out) => {
    put("job.json", job);
    return spawnSync(process.execPath, [script, "export", "job.json", snapshot, out, "--offline"],
      { cwd: dir, encoding: "utf8" });
  };
  const plain = exportTo("plain");
  assert.equal(plain.status, 0, plain.stderr);
  assert.deepEqual(readdirSync(join(dir, "plain")).sort(),
    ["build-manifest.json", "paper.json", "抽样种子.md", "论文.docx", submissionFilename(readPaper(paper))].sort());
  assert.match(readFileSync(join(dir, "plain", "抽样种子.md"), "utf8"), /新种子（SHA-256） [a-f0-9]{64}/u);
  const word = await readDocxText(readFileSync(join(dir, "plain", submissionFilename(readPaper(paper)))));
  assert.ok(word.paragraphs.includes(paper.title));
  job.html = true;
  job.ppt = true;
  job.pptx = "fixture.pptx";
  // Minimal OOXML pieces only for the attachment gate.
  const deck = new OOXMLZip();
  deck.file("ppt/presentation.xml", "<presentation/>");
  deck.file("ppt/slides/slide1.xml", "<slide/>");
  writeFileSync(join(dir, "fixture.pptx"), await deck.generateAsync({ type: "nodebuffer" }));
  const extended = exportTo("extended");
  assert.equal(extended.status, 0, extended.stderr);
  assert.ok(readdirSync(join(dir, "extended")).includes("论文汇报.pptx"));
  assert.ok(readdirSync(join(dir, "extended")).includes("论文思维导图.html"));
  paper.thesis = "正文测试修改。";
  put(snapshot, paper);
  assert.match(exportTo("stale").stderr, /指纹不符/u);
});
