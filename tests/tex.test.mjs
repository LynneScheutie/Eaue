import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { readPaper } from "../scripts/evidence.mjs";
import { assertPatchSafe, parseTex, renderTex } from "../scripts/tex-paper.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const readJson = (name) => JSON.parse(readFileSync(join(root, "examples", name), "utf8"));

// readPaper marks claims with an id; parseTex marks them with a type. Normalise both to compare.
const shape = (part) => (part.type === undefined)
  ? { prose: typeof part === "string" ? part : part.text }
  : {
    type: part.type, text: part.text, label: part.label,
    premises: part.premises?.length ? part.premises : undefined,
    evidence: part.evidence?.length
      ? part.evidence.map((entry) => `${entry.source.id ?? entry.source}@${entry.locator}`) : undefined,
  };

test("both shipped examples survive a tex round trip unchanged", () => {
  for (const name of ["research.json", "case-cn-ai.json"]) {
    const paper = readPaper(readJson(name));
    const tex = renderTex(paper);
    const back = parseTex(tex);
    assert.equal(back.title, paper.title, name);
    assert.equal(back.subtitle || "", paper.subtitle, name);
    assert.equal(back.abstract, paper.abstract, name);
    assert.deepEqual(back.keywords, paper.keywords, name);
    assert.equal(back.question, paper.question, name);
    assert.equal(back.thesis, paper.thesis, name);
    assert.equal(back.sections.length, paper.sections.length, name);
    for (const [s, section] of paper.sections.entries()) {
      assert.equal(back.sections[s].heading, section.heading, `${name} ${section.heading}`);
      assert.equal(back.sections[s].paragraphs.length, section.paragraphs.length, `${name} ${section.heading}`);
      for (const [p, parts] of section.paragraphs.entries()) {
        const returned = back.sections[s].paragraphs[p];
        assert.equal(returned.length, parts.length, `${name} ${section.heading} 第 ${p + 1} 段`);
        for (const [k, part] of parts.entries()) {
          assert.deepEqual(shape(returned[k]), shape(part), `${name} ${section.heading} 第 ${p + 1} 段第 ${k + 1} 片段`);
        }
      }
    }
  }
});

test("tex is far smaller than research.json for the same manuscript", () => {
  const raw = readFileSync(join(root, "examples", "case-cn-ai.json"), "utf8");
  const paper = readPaper(JSON.parse(raw));
  const tex = renderTex(paper);
  assert.ok(tex.length < raw.length / 2, `tex ${tex.length} 应远小于 JSON ${raw.length}`);
});

test("citation commands reject malformed input", () => {
  const paper = (body) => `\\title{测试}\n\\begin{abstract}\n${"摘".repeat(200)}\n\\end{abstract}\n\\kw{甲、乙、丙}\n\\section{一}\n\n${body}\n`;
  assert.throws(() => parseTex(paper("\\claim{句子。}")), /缺少 \\src\{\} 或 \\pre\{\}/u);
  assert.throws(() => parseTex(paper("\\src{S1@第2页}")), /前没有 \\claim\{\} 或 \\quote\{\}/u);
  assert.throws(() => parseTex(paper("\\claim{句子。}\\src{S1@第2页}\\src{S2@第3页}")), /重复出现/u);
  assert.throws(() => parseTex(paper("\\claim{句子。}\\src{X1@第2页}")), /引注须写成/u);
  assert.throws(() => parseTex(paper("\\claim{句子。}\\pre{c2}")), /须写成 \\pre\{C2,C5\}/u);
  assert.throws(() => parseTex(paper("\\claim{句子。}\\src{S1@第2页")), /没有闭合/u);
  assert.throws(() => parseTex("\\title{只有题目}"), /abstract/u);
  assert.throws(() => parseTex(paper("正文但缺少章节").replace("\\section{一}\n\n", "")), /\\section\{\}/u);
});

test("a claim may carry premises and sources at once, and a quote needs a source", () => {
  const body = "\\claim{推论。}\\pre{C1,C2}\\src{S1@第9页}\\label{短标签}散文。\\quote{逐字引文。}\\src{S2@第4页}";
  const tex = `\\title{测试}\n\\begin{abstract}\n${"摘".repeat(200)}\n\\end{abstract}\n\\kw{甲、乙、丙}\n\\section{一}\n\n${body}\n`;
  const [parts] = parseTex(tex).sections[0].paragraphs;
  assert.deepEqual(parts[0], {
    type: "inference", text: "推论。", premises: ["C1", "C2"],
    evidence: [{ source: "S1", locator: "第9页", relation: "support" }], label: "短标签",
  });
  assert.equal(parts[1], "散文。");
  assert.deepEqual(parts[2], {
    type: "quote", text: "逐字引文。",
    evidence: [{ source: "S2", locator: "第4页", relation: "support" }],
  });
});

test("prose patches may not add, drop or rewrite a citation command", () => {
  const original = "\\claim{这是句子。}\\src{S1@第2页}";
  assert.doesNotThrow(() => assertPatchSafe(original, "\\claim{这是改写后的句子。}\\src{S1@第2页}", "测试"));
  assert.throws(() => assertPatchSafe(original, "\\claim{这是句子。}\\src{S1@第3页}", "测试"), /引注只能改台账/u);
  assert.throws(() => assertPatchSafe(original, "\\claim{这是句子。}", "测试"), /引注只能改台账/u);
  assert.throws(() => assertPatchSafe(original, "\\claim{这是句子。}\\src{S2@第2页}", "测试"), /引注只能改台账/u);
  assert.throws(() => assertPatchSafe(original, "\\quote{这是句子。}\\src{S1@第2页}", "测试"), /引注只能改台账/u);
});

test("compile rebuilds research.json from tex and the ledger", async (t) => {
  const { mkdtempSync, rmSync, writeFileSync, readFileSync: read } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { compile } = await import("../scripts/compile.mjs");
  const dir = mkdtempSync(join(tmpdir(), "eaue-compile-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const put = (name, value) => writeFileSync(join(dir, name), value);

  put("paper.tex", [
    "\\title{合成论文}", "\\begin{abstract}", "摘".repeat(200), "\\end{abstract}",
    "\\kw{甲、乙、丙}", "\\section{一、开始}", "",
    "\\claim{第一句有来源。}\\src{S7@第12页}", "",
    "\\claim{第二句是推论。}\\pre{C1}", "",
    "\\claim{第三句带限定。}\\src{S3@第4页~qualify}",
  ].join("\n"));
  put("sources.md", [
    "## 来源", "| id | kind | authors | title | venue | published | language | work | access | accessed_on |",
    "|---|---|---|---|---|---|---|---|---|---|",
    "| S3 | book | 乙 | 书乙 | 社乙 | 2020 | zh | original | fulltext | 2026-12-01 |",
    "| S7 | book | 甲 | 书甲 | 社甲 | 2019 | zh | original | fulltext | 2026-12-01 |",
  ].join("\n"));
  put("audit.md", [
    "## 来源核验", "| source | round | status | evidence | finding |", "|---|---|---|---|---|",
    "| S3 | identity | pass | 依据 | 发现 |", "| S7 | identity | pass | 依据 | 发现 |",
  ].join("\n"));
  put("brief.json", JSON.stringify({ title: "合成论文", words: 1, sections: [{ heading: "一、开始" }] }));

  const { data } = compile(dir);
  // Numbering follows citation order, not the ledger ids.
  assert.equal(data.sources[0].id, "S1");
  assert.equal(data.sources[0].authors, "甲");
  assert.equal(data.sources[1].id, "S2");
  assert.equal(data.sources[1].authors, "乙");
  const [first, , third] = data.sections[0].paragraphs.map(([part]) => part);
  assert.deepEqual([first.id, first.evidence[0].source, first.evidence[0].relation], ["C1", "S1", "support"]);
  assert.deepEqual([third.id, third.evidence[0].source, third.evidence[0].relation], ["C3", "S2", "qualify"]);

  // An uncited source, an unknown premise or a missing ledger row must stop the build.
  put("sources.md", read(join(dir, "sources.md"), "utf8") + "\n| S9 | book | 丙 | 书丙 | 社丙 | 2021 | zh | original | fulltext | 2026-12-01 |");
  assert.throws(() => compile(dir), /没有被正文引用/u);
});
