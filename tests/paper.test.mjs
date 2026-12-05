import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { readDocxText } from "../scripts/docx-text.mjs";
import { expectedSectionCount, readPaper, unregisteredNumbers } from "../scripts/evidence.mjs";
import { LAYOUT_NOTICE, sha256, submissionFilename } from "../scripts/paper-snapshot.mjs";
import { verifySourceIdentities } from "../scripts/verify-sources.mjs";
import { OOXMLZip } from "../vendor/docx.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const casePath = join(root, "examples", "case-cn-ai.json");
const samplePath = join(root, "examples", "research.json");
const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));
const rawClaims = (data) => data.sections.flatMap(({ paragraphs }) => paragraphs.flat()).filter((part) => typeof part === "object");

function scratch(t) {
  const dir = mkdtempSync(join(tmpdir(), "eaue-test-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function cli(script, ...args) {
  const result = spawnSync(process.execPath, [join(root, "scripts", script), ...args], { encoding: "utf8" });
  if (result.error) throw result.error;
  return result;
}

function build(input, output, ...args) {
  const result = cli("build-paper.mjs", input, output, "--offline", ...args);
  assert.equal(result.status, 0, result.stderr);
}

test("section count follows target words", () => {
  assert.equal(expectedSectionCount(999), null);
  assert.equal(expectedSectionCount(1000), 4);
  assert.equal(expectedSectionCount(8000), 8);
  assert.equal(expectedSectionCount(12000), 10);
});

test("section order rejects content after the conclusion", () => {
  const data = readJson(casePath);
  const last = data.sections.length - 1;
  [data.sections[last].heading, data.sections[last - 1].heading] = [
    data.sections[last - 1].heading, data.sections[last].heading,
  ];
  assert.throws(() => readPaper(data), /结语或结论必须且只能位于 sections 的最后一项/u);
});

test("case fixture retains the paper and its source locators", () => {
  const paper = readPaper(readJson(casePath));
  assert.equal(paper.abstract.match(/\p{Unified_Ideograph}/gu).length, 232);
  assert.equal(paper.abstractCount, 235);
  assert.equal(paper.keywords.length, 5);
  assert.equal(paper.bodyCount, 8113);
  assert.equal(paper.targetWords, 8000);
  assert.equal(paper.sections.length, 8);
  assert.equal(paper.claims.size, 31);
  assert.equal(paper.sources.size, 19);
  assert.deepEqual([...paper.claims].map(([id, { footnote }]) => id === `C${footnote}`), Array(31).fill(true));
  const firstUse = new Set([...paper.claims.values()].flatMap((claim) => claim.evidence.map(({ source }) => source.id)));
  assert.deepEqual([...firstUse], Array.from({ length: 19 }, (_, i) => `S${i + 1}`));
  assert.ok(paper.counterexample.grounds.every((id) => paper.claims.has(id)));
  assert.equal(readPaper(readJson(samplePath)).format.statusLabel, "论文审阅稿");
});

test("build, rebuild and detect a changed sentence in the saved DOCX", async (t) => {
  const base = scratch(t);
  const out = join(base, "first");
  const second = join(base, "second");
  build(casePath, out);
  build(casePath, second);
  const submissionName = submissionFilename(readJson(join(out, "paper.json")));
  assert.deepEqual(readdirSync(out).sort(), ["build-manifest.json", "paper.json", "论文.docx", submissionName, "论文思维导图.html"].sort());

  const manifest = readJson(join(out, "build-manifest.json"));
  const record = readJson(join(out, "paper.json"));
  const trace = readFileSync(join(out, "论文思维导图.html"), "utf8");
  assert.equal(manifest.input_sha256, sha256(readFileSync(casePath)));
  assert.equal(manifest.paper_sha256, sha256(readFileSync(join(out, "paper.json"))));
  assert.match(manifest.script_version, /^\d+\.\d+\.\d+$/u);
  assert.match(manifest.script_sha256, /^[a-f0-9]{64}$/u);
  assert.ok(manifest.fonts.latin && manifest.fonts.east_asian);
  assert.ok(Number.isFinite(Date.parse(manifest.built_at)));
  assert.equal(manifest.layout_verified, false);
  assert.equal(manifest.doi_verification.mode, "offline");
  assert.ok(record.limitations.includes(LAYOUT_NOTICE));
  assert.ok(trace.includes(LAYOUT_NOTICE));
  assert.ok(trace.includes('id="counterexample"'));

  const docxPath = join(out, "论文.docx");
  const bytes = readFileSync(docxPath);
  const { paragraphs, footnotes } = await readDocxText(bytes);
  const packageZip = await OOXMLZip.loadAsync(bytes);
  const documentXml = await packageZip.file("word/document.xml").async("string");
  const coreXml = await packageZip.file("docProps/core.xml").async("string");
  assert.ok(coreXml.includes(`<dc:title>${record.title}——${record.subtitle}</dc:title>`));
  assert.ok(trace.includes(`<h1>${record.title}——${record.subtitle}</h1>`));
  assert.deepEqual(paragraphs.slice(0, 5), [
    record.title, record.subtitle, "作者（待填写）", record.format.abstractLabel + record.abstract,
    record.format.keywordLabel + record.keywords.join(record.format.keywordSeparator),
  ]);
  assert.ok(paragraphs.includes(record.format.limitationsHeading));
  assert.ok(paragraphs.includes(LAYOUT_NOTICE));
  assert.ok(paragraphs.includes("正文 8113 字（不含标题与参考文献；目标 8000 字）"));
  assert.match(documentXml, /<w:footnotePr><w:pos w:val="pageBottom"\/><\/w:footnotePr>/u);
  const seven = documentXml.match(/<w:p>[^]*?<\/w:p>/gu).find((p) => p.includes(record.sections[6].heading));
  assert.match(seven, /<w:b\s*\/>/u);
  assert.match(footnotes[4][0], /前提 C1、C2、C3、C8（脚注 8）/u);
  assert.equal(Object.keys(footnotes).length, 31);
  const printed = [...documentXml.matchAll(/<w:footnoteReference w:id="(\d+)"\/>/gu)].map((hit) => Number(hit[1]));
  const expectedIds = Array.from({ length: 31 }, (_, i) => i + 1);
  assert.deepEqual(printed, expectedIds);
  assert.deepEqual(Object.keys(footnotes).map(Number), expectedIds);
  const labels = { fact: "文献事实", quote: "直接引文", inference: "作者推论" };
  for (const { id, type } of rawClaims(record)) {
    const article = `<article class="proof" id="${id}" data-proof="${id}">\n    <p class="eyebrow">${id} · ${labels[type]} · Word 脚注 ${id.slice(1)}</p>`;
    assert.ok(trace.includes(article), id);
  }
  assert.ok(trace.includes('href="#C8" data-claim="C8">C8（脚注 8）'));
  const refs = paragraphs.slice(paragraphs.indexOf("参考文献") + 1, paragraphs.indexOf(record.format.limitationsHeading));
  assert.deepEqual(refs.map((p) => p.match(/^\[(S\d+)\]/u)?.[1]), Array.from({ length: 19 }, (_, i) => `S${i + 1}`));
  assert.ok(refs.some((p) => p.includes("季度截至 2025-04-27")));
  assert.ok(refs.some((p) => p.includes("季度截至 2025-07-27")));
  assert.deepEqual(await readDocxText(readFileSync(join(second, "论文.docx"))), { paragraphs, footnotes });
  assert.equal(manifest.word_text_sha256, readJson(join(second, "build-manifest.json")).word_text_sha256);
  assert.equal(manifest.word_text_sha256, sha256(JSON.stringify({ paragraphs, footnotes })));

  const submissionPath = join(out, submissionName);
  const submissionBytes = readFileSync(submissionPath);
  const submission = await readDocxText(submissionBytes);
  const submissionZip = await OOXMLZip.loadAsync(submissionBytes);
  const submissionXml = await submissionZip.file("word/document.xml").async("string");
  const bodyEnd = paragraphs.indexOf("参考文献");
  assert.deepEqual(submission.paragraphs.slice(0, bodyEnd), paragraphs.slice(0, bodyEnd));
  // The submission version carries neither the research limitations nor the word count.
  assert.ok(!submission.paragraphs.includes(record.format.limitationsHeading));
  for (const limit of record.limitations) assert.ok(!submission.paragraphs.includes(limit), limit);
  assert.ok(!submission.paragraphs.includes(LAYOUT_NOTICE));
  assert.ok(!submission.paragraphs.some((p) => p.startsWith("正文 8113 字") || /^\[S\d+\]/u.test(p)));
  // Bibliography labels belong to the bibliography, and each source note is self-contained.
  const submissionRefs = submission.paragraphs.slice(submission.paragraphs.indexOf("参考文献") + 1);
  assert.deepEqual(submissionRefs.map((p) => p.match(/^【(\d+)】/u)?.[1]),
    Array.from({ length: 19 }, (_, i) => String(i + 1)));
  assert.equal(submission.paragraphs.at(-1), submissionRefs.at(-1));
  assert.deepEqual(Object.keys(submission.footnotes).map(Number), expectedIds);
  assert.deepEqual([...submissionXml.matchAll(/<w:footnoteReference w:id="(\d+)"\/>/gu)].map((hit) => Number(hit[1])), expectedIds);
  assert.match(submissionXml, /<w:footnotePr><w:pos w:val="pageBottom"\/><\/w:footnotePr>/u);
  assert.match(documentXml, /<w:hyperlink\b/u);
  assert.match(await packageZip.file("word/footnotes.xml").async("string"), /<w:hyperlink\b/u);
  for (const part of ["word/document.xml", "word/footnotes.xml"]) {
    assert.doesNotMatch(await submissionZip.file(part).async("string"), /<w:hyperlink\b/u);
  }
  for (const part of ["word/_rels/document.xml.rels", "word/_rels/footnotes.xml.rels"]) {
    const relationships = submissionZip.file(part);
    if (relationships) assert.doesNotMatch(await relationships.async("string"), /\/hyperlink"/u);
  }
  assert.equal(submission.footnotes[4][0].trim(), "参见本文脚注 1、2、3、8。");
  for (const [id, lines] of Object.entries(submission.footnotes)) {
    assert.doesNotMatch(lines.join(""), /\[[CS]\d+\]|【\d+】|查看出处/u, id);
  }
  for (const claim of readPaper(record, { publicSnapshot: true }).claims.values()) {
    const submittedNote = submission.footnotes[claim.footnote].join(" ");
    const researchNote = footnotes[claim.footnote].join(" ");
    for (const { source, locator } of claim.evidence) {
      assert.ok(submittedNote.includes(source.title));
      assert.ok(submittedNote.includes(locator), claim.id);
      assert.ok(submittedNote.includes(source.authors), claim.id);
      assert.ok(researchNote.includes(locator), claim.id);
    }
  }
  for (const [zip, xml] of [[packageZip, documentXml], [submissionZip, submissionXml]]) {
    const styles = await zip.file("word/styles.xml").async("string");
    const byId = (id) => styles.match(new RegExp(`<w:style\\b[^>]*w:styleId="${id}"[^]*?</w:style>`, "u"))?.[0];
    for (const [id, size] of [["Title", 32], ["Heading1", 24], ["EaueBibliography", 21], ["FootnoteText", 21]]) {
      assert.match(byId(id), new RegExp(`<w:sz w:val="${size}"`, "u"), id);
    }
    for (const id of ["Title", "Heading1"]) assert.match(byId(id), /<w:b\s*\/>/u);
    assert.match(styles, /<w:docDefaults>[^]*?<w:sz w:val="24"/u);
    const top = xml.match(/<w:p>[^]*?<\/w:p>/gu);
    const author = top.find((p) => p.includes("作者（待填写）"));
    assert.match(author, /<w:b\s*\/>/u);
    assert.match(author, /<w:sz w:val="28"/u);
    for (const label of [record.format.abstractLabel, record.format.keywordLabel]) {
      const front = top.find((p) => p.includes(label));
      assert.deepEqual([...front.matchAll(/<w:sz w:val="(\d+)"/gu)].map((hit) => hit[1]), ["24", "24"]);
      assert.equal((front.match(/<w:b\s*\/>/gu) ?? []).length, 1);
    }
    assert.equal(top.filter((p) => p.includes('w:val="EaueBibliography"')).length, 19);
  }
  assert.equal(manifest.schema_version, 5);
  assert.equal(manifest.submission_word_text_sha256, sha256(JSON.stringify(submission)));
  assert.deepEqual(await readDocxText(readFileSync(join(second, submissionName))), submission);

  const unchanged = cli("check-drift.mjs", out);
  assert.equal(unchanged.status, 0, unchanged.stderr);
  const oldSentence = "如果失去一代先进芯片就意味着失去生存，那么能否证明少买芯片的一方将无法维持基本社会功能？";
  const newSentence = "这句话在交付之后被修改了。";
  assert.ok(documentXml.includes(oldSentence));
  packageZip.file("word/document.xml", documentXml.replace(oldSentence, newSentence));
  writeFileSync(docxPath, await packageZip.generateAsync({ type: "nodebuffer" }));
  const drifted = cli("check-drift.mjs", out);
  assert.equal(drifted.status, 1, drifted.stderr);
  assert.ok(drifted.stderr.includes(oldSentence));
  assert.ok(drifted.stderr.includes(newSentence));
  assert.equal((drifted.stderr.match(/文档段落（/gu) ?? []).length, 1);

  writeFileSync(docxPath, bytes);
  assert.ok(submissionXml.includes(oldSentence));
  submissionZip.file("word/document.xml", submissionXml.replace(oldSentence, newSentence));
  writeFileSync(submissionPath, await submissionZip.generateAsync({ type: "nodebuffer" }));
  const submissionDrift = cli("check-drift.mjs", out);
  assert.equal(submissionDrift.status, 1, submissionDrift.stderr);
  assert.ok(submissionDrift.stderr.includes(submissionName) && submissionDrift.stderr.includes(newSentence));
});

test("prose numbers and sparse claim sections are reported without blocking the build", (t) => {
  const base = scratch(t);
  const input = join(base, "research.json");
  const data = readJson(casePath);
  data.sections[0].paragraphs[0].push("这一项在散文里写成了 74.4%，并且只用了 12 个百分点。");
  writeFileSync(input, JSON.stringify(data), "utf8");
  const paper = readPaper(data, { warn: () => {} });
  assert.deepEqual(paper.proseNumbers.map(({ value }) => value), ["74.4%", "12"]);
  assert.deepEqual(
    paper.sectionStats.map(({ claims, paragraphs }) => [claims, paragraphs]),
    [[4, 4], [4, 5], [3, 6], [8, 6], [5, 6], [3, 6], [3, 5], [1, 3]],
  );
  const out = join(base, "out");
  const result = cli("build-paper.mjs", input, out, "--offline");
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /論点密度の低い章：/u);
  assert.match(result.stderr, /未登録の数値が 2 件/u);
  assert.deepEqual(
    unregisteredNumbers("R1 在 2024 年把 pass@1 从 15.6% 提到 77.9%，GPT-4o 只有9.3%。"),
    ["15.6%", "77.9%", "9.3%"],
  );
});

test("invalid C order fails from the build entry point and S inversions identify both IDs", (t) => {
  const base = scratch(t);
  const caseData = readJson(casePath);
  const claims = rawClaims(caseData);
  [claims[3].id, claims[4].id] = [claims[4].id, claims[3].id];
  const input = join(base, "reordered.json");
  writeFileSync(input, JSON.stringify(caseData));
  const output = join(base, "out");
  const result = cli("build-paper.mjs", input, output, "--offline");
  assert.equal(result.status, 1);
  assert.match(result.stderr, /C5 の位置は C4/u);
  assert.deepEqual(readdirSync(base), ["reordered.json"]);

  const reordered = readJson(casePath);
  const swaps = { S14: "S18", S18: "S14" };
  for (const source of reordered.sources) source.id = swaps[source.id] ?? source.id;
  for (const claim of rawClaims(reordered)) {
    for (const e of claim.evidence ?? []) e.source = swaps[e.source] ?? e.source;
  }
  assert.throws(() => readPaper(reordered), /S18 が S15 より先/u);
});

test("abstract bounds, body tolerance, simplified prose and quote exemption", () => {
  for (const length of [199, 200, 300, 301]) {
    const data = readJson(samplePath);
    data.abstract = "字".repeat(length);
    if (length === 199 || length === 301) {
      assert.throws(() => readPaper(data), new RegExp(`入力は ${length} 字`, "u"));
    } else assert.equal(readPaper(data).abstractCount, length);
  }
  for (const length of [96, 97, 103, 104]) {
    const data = readJson(samplePath);
    data.target_words = 100;
    data.thesis_claims = [];
    data.sources = [];
    data.sections = [{ heading: "正文", paragraphs: [["字".repeat(length)]] }];
    if (length === 96 || length === 104) assert.throws(() => readPaper(data), /±3%/u);
    else assert.equal(readPaper(data).bodyCount, length);
  }
  const cases = [
    (data) => { data.abstract = "かな" + data.abstract; },
    (data) => { data.sections[0].heading = "題目"; },
    (data) => { rawClaims(data)[0].text += "繁體"; },
    (data) => { rawClaims(data)[0].label = "發展"; },
    (data) => { data.limitations[0] = "研究範圍"; },
  ];
  for (const change of cases) {
    const data = readJson(samplePath);
    change(data);
    assert.throws(() => readPaper(data), /簡体字中国語/u);
  }
  const quoted = readJson(samplePath);
  const first = rawClaims(quoted)[0];
  first.type = "quote";
  first.text = "「國際を開く。」";
  delete first.label;
  quoted.sources[0].title = "研究の國際化";
  quoted.sources[0].checks[0].title = quoted.sources[0].title;
  assert.equal(readPaper(quoted).claims.get("C1").text, first.text);
  const hidden = readJson(samplePath);
  hidden.format = { statusLabel: null };
  assert.throws(() => readPaper(hidden), /format.statusLabel/u);
});

test("counterexample grounds, explicit absence of external counterevidence, duplicate sources and publication date", () => {
  const data = readJson(casePath);
  const missing = structuredClone(data);
  missing.counterexample.grounds.push("C99");
  assert.throws(() => readPaper(missing), /counterexample.grounds.*C99/u);
  data.limitations = data.limitations.filter((x) => !x.includes("外部反证"));
  assert.throws(() => readPaper(data), /外部反证/u);
  const c4 = rawClaims(data).find(({ id }) => id === "C4");
  c4.evidence = [{ source: "S1", relation: "counter", locator: "讨论第1段", reading: "限制了命题适用的条件。" }];
  const duplicate = rawClaims(data)[0];
  duplicate.evidence.push({ ...duplicate.evidence[0], locator: "第2段" });
  const warnings = [];
  assert.equal(readPaper(data, { warn: (message) => warnings.push(message) }).claims.size, 31);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /C1.*S1/u);
  const source = data.sources[0];
  delete source.published;
  delete source.version;
  assert.throws(() => readPaper(data), /published または version/u);
  source.version = "2017 年版";
  assert.throws(() => readPaper(data), /published/u);
  source.published = "2017";
  assert.equal(readPaper(data, { warn: () => {} }).sources.get("S1").version, "2017 年版");
});

test("offline snapshots omit private paths and still check source structure and local file hashes", (t) => {
  const base = scratch(t);
  const output = join(base, "output");
  const input = join(base, "input.json");
  const local = join(base, "private-source.txt");
  const data = readJson(samplePath);
  writeFileSync(local, "original evidence");
  const first = data.sources[0];
  first.kind = "report";
  first.local_file = local;
  first.local_reference = "版本记录 A";
  first.file_sha256 = sha256(readFileSync(local));
  delete first.url;
  delete first.checks;
  writeFileSync(input, JSON.stringify({ ...data, debug_private_path: local }));
  build(input, output, "--layout-verified");
  const serialized = readFileSync(join(output, "paper.json"), "utf8");
  const snapshot = JSON.parse(serialized);
  assert.doesNotMatch(serialized, /local_file|debug_private_path|private-source\.txt/u);
  assert.ok(snapshot.sources[0].file_sha256);
  assert.ok(!snapshot.limitations.includes(LAYOUT_NOTICE));
  assert.ok(readJson(join(output, "build-manifest.json")).layout_verified);
  writeFileSync(local, "changed evidence");
  const wrongHash = cli("build-paper.mjs", input, join(base, "bad-hash"), "--offline");
  assert.equal(wrongHash.status, 1);
  assert.match(wrongHash.stderr, /SHA-256 が一致しません/u);
  unlinkSync(local);
  assert.equal(cli("check-drift.mjs", output).status, 0);
  data.sources[1].checks.pop();
  writeFileSync(input, JSON.stringify(data));
  const wrongStructure = cli("build-paper.mjs", input, join(base, "bad-structure"), "--offline");
  assert.equal(wrongStructure.status, 1);
  assert.match(wrongStructure.stderr, /独立した二つ/u);
});

test("DOI verification refreshes the cache, falls back locally and rejects a live mismatch", async (t) => {
  const base = scratch(t);
  const cache = join(base, ".eaue-cache.json");
  const { sources } = readPaper(readJson(casePath));
  const source = [...sources.values()].find(({ doi }) => doi === "10.2307/2009958");
  const oneSource = new Map([[source.id, source]]);
  let mode = "good";
  let calls = 0;
  t.mock.method(globalThis, "fetch", async () => {
    calls++;
    if (mode === "unreachable") throw new Error("no route");
    const title = mode === "good" ? source.title : "Another paper";
    return Response.json({ message: {
      DOI: source.doi, title, author: [{ family: "Jervis" }], issued: { "date-parts": [[1978]] },
    } });
  });

  const online = await verifySourceIdentities(oneSource, base);
  assert.deepEqual(online, { mode: "registry", refreshed: 1, cached: 0 });
  const before = readJson(cache);
  assert.equal(before.records[source.doi].record.titles[0], source.title);
  const ran = calls;
  assert.deepEqual(await verifySourceIdentities(oneSource, base, { offline: true }), {
    mode: "offline", refreshed: 0, cached: 0,
  });
  assert.equal(calls, ran);
  mode = "unreachable";
  t.mock.method(console, "warn", () => {});
  assert.equal((await verifySourceIdentities(oneSource, base)).cached, 1);
  mode = "mismatch";
  await assert.rejects(verifySourceIdentities(oneSource, base), /表題が登録機関の書誌と一致しません/u);
  assert.deepEqual(readJson(cache), before);
});

// Synthetic identities and reserved URLs exercise validation only.
function translatedFixture() {
  const data = readJson(samplePath);
  const source = data.sources[0];
  const imprint = { authors: "甲·乙", translators: "丙一、丁二", nationality: "英", edition: "第2版", venue: "测试出版社" };
  Object.assign(source, imprint, {
    work: "translation", kind: "book", language: "zh", published: "2020", title: "测试书名",
    url: "https://example.org/edition/2",
    checks: [{ ...imprint, title: "测试书名", author: "甲·乙", provider: "测试目录",
      url: "https://example.org/edition/2", year: "2020", date: "2026-12-01" }],
  });
  const claim = rawClaims(data)[0];
  claim.type = "quote";
  claim.evidence[0].locator = "第31页";
  claim.evidence[0].verification_note = "扫描第45页";
  claim.evidence.push({ ...claim.evidence[0], locator: "第52页", verification_note: "扫描第66页" });
  return data;
}

test("translated edition, co-translators and every pinpoint survive both DOCX files, HTML and drift check", async (t) => {
  const dir = scratch(t);
  const input = join(dir, "translated.json");
  const out = join(dir, "out");
  writeFileSync(input, JSON.stringify(translatedFixture()));
  build(input, out);
  const expected = "[英]甲·乙：《测试书名》（第2版），丙一、丁二译，测试出版社2020年版";
  const translated = translatedFixture();
  for (const name of ["论文.docx", submissionFilename(translated)]) {
    const { paragraphs, footnotes } = await readDocxText(readFileSync(join(out, name)));
    assert.ok(paragraphs.some((p) => p.includes(expected + "。")));
    const note = footnotes[1].join("");
    for (const page of [31, 52]) assert.ok(note.includes(expected + "，第" + page + "页。"));
    assert.doesNotMatch(note, /参见/u);
    assert.equal(note.includes("扫描第45页"), name === "论文.docx");
  }
  const map = readFileSync(join(out, "论文思维导图.html"), "utf8").split('<script type="application/json"')[0];
  assert.ok(map.includes(expected + "，第31页。") && map.includes(expected + "，第52页。"));
  assert.equal(readJson(join(out, "paper.json")).sources[0].checks[0].translators, "丙一、丁二");
  const drift = cli("check-drift.mjs", out);
  assert.equal(drift.status, 0, drift.stderr);
});

test("missing, speculative, mismatched or mixed-edition attribution cannot pass through custom text or offline mode", (t) => {
  const dir = scratch(t);
  const input = join(dir, "bad.json");
  const out = join(dir, "bad");
  for (const [key, value] of [["authors", null], ["authors", "作者不详"], ["authors", "佚名"], ["work", null],
    ["work", "original"], ["edition", null], ["edition", "待核"], ["translators", "某某"], ["translators", "丙一等"],
    ["venue", null], ["published", null], ["nationality", null], ["citation", "《测试书名》"]]) {
    const data = translatedFixture();
    data.sources[0][key] = value;
    assert.throws(() => readPaper(data), /sources\[0\]/u, key);
  }
  for (const key of ["authors", "translators", "edition", "venue", "nationality", "year"]) {
    const data = translatedFixture();
    data.sources[0].checks[0][key] = "不一致的记录";
    assert.throws(() => readPaper(data), /sources\[0\]/u, key);
  }
  const data = translatedFixture();
  const checks = data.sources[0].checks;
  checks.push({ ...checks[0] });
  delete checks[0].edition;
  delete checks[1].translators;
  writeFileSync(input, JSON.stringify(data));
  const result = cli("build-paper.mjs", input, out, "--offline");
  assert.equal(result.status, 1);
  assert.match(result.stderr, /翻訳版/u);
  assert.deepEqual(readdirSync(dir), ["bad.json"]);
});

test("original articles keep the named author and journal, and a vague locator cannot stand in for a pinpoint", () => {
  const data = translatedFixture();
  const source = data.sources[0];
  source.work = "original";
  source.kind = "journal";
  source.issue = "3";
  source.venue = "测试法学";
  for (const row of [source, source.checks[0]]) {
    for (const key of ["translators", "edition", "nationality"]) delete row[key];
  }
  source.checks[0].venue = source.venue;
  const paper = readPaper(data, { warn: () => {} });
  assert.equal(paper.sources.get("S1").citation, "甲·乙：《测试书名》，载《测试法学》2020年第3期。");
  source.translators = "丙一";
  assert.throws(() => readPaper(data), /translators/u);
  delete source.translators;
  for (const locator of ["全文", "待核", "相关章节", "可能是第5页", ""]) {
    rawClaims(data)[0].evidence[0].locator = locator;
    assert.throws(() => readPaper(data), /locator/u);
  }
});

test("a saved footnote edit triggers the full comparison, including escaped characters", async (t) => {
  const dir = scratch(t);
  const input = join(dir, "in.json");
  const out = join(dir, "output");
  const data = readJson(samplePath);
  data.title = "复核 A & B <资料> “引文”";
  rawClaims(data)[0].evidence[0].locator = "第3段 A & B <1> '甲' \"乙\"";
  writeFileSync(input, JSON.stringify(data));
  build(input, out);
  const full = cli("check-drift.mjs", "--full", out);
  assert.equal(full.status, 0, full.stderr);
  const path = join(out, submissionFilename(data));
  const zip = await OOXMLZip.loadAsync(readFileSync(path));
  const xml = await zip.file("word/footnotes.xml").async("string");
  zip.file("word/footnotes.xml", xml.replace("第3段", "第8段"));
  writeFileSync(path, await zip.generateAsync({ type: "nodebuffer" }));
  const changed = cli("check-drift.mjs", out);
  assert.equal(changed.status, 1);
  assert.match(changed.stderr, /脚注 1/u);
  assert.match(changed.stderr, /第8段/u);
});

test("a hashed translation needs a matching local imprint and an exact location", (t) => {
  const dir = scratch(t);
  const input = join(dir, "local.json");
  const out = join(dir, "output");
  const data = translatedFixture();
  const source = data.sources[0];
  const { authors, translators, venue, edition, nationality } = source;
  const bytes = [authors, translators, venue, edition, nationality, "2020"].join("\n");
  writeFileSync(join(dir, "private.txt"), bytes);
  delete source.url;
  delete source.checks;
  Object.assign(source, { local_file: "private.txt", local_reference: "测试藏本第2版", file_sha256: sha256(bytes),
    local_check: { authors, translators, venue, edition, nationality, year: "2020", locator: "版权页" } });
  writeFileSync(input, JSON.stringify(data));
  build(input, out);
  assert.equal(cli("check-drift.mjs", "--full", out).status, 0);
  source.local_check.locator = "待核";
  assert.throws(() => readPaper(data), /locator/u);
});

test("vague attribution is rejected in unregistered prose and non-quoted claims", () => {
  const data = readJson(samplePath);
  data.sections[0].paragraphs[0][0] = "学界普遍认为这一点。";
  assert.throws(() => readPaper(data), /著者と根拠/u);
  data.sections[0].paragraphs[0][0] = "下面考察依据。";
  rawClaims(data)[0].text = "有学者认为该结论适用。";
  assert.throws(() => readPaper(data), /著者と根拠/u);
});
