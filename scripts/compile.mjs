// Compile paper.tex + sources.md + audit.md + brief.json into research.json.
// The model writes the three text files; research.json is derived and never hand-edited.
//
//   node scripts/compile.mjs 任务目录
//   node scripts/compile.mjs 任务目录 --out research.json
//
// Exit status is non-zero and nothing is written when the manuscript, the ledger and the
// brief disagree, so a broken build can never reach the DOCX renderer.

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseTex } from "./tex-paper.mjs";
import { parseAudit, parseSources } from "./ledger.mjs";
import { expectedSectionCount } from "./evidence.mjs";

const read = (path) => readFileSync(path, "utf8").replace(/^\uFEFF/u, "");
const readJson = (path) => JSON.parse(read(path));

const SOURCE_KEYS = new Set([
  "id", "kind", "authors", "title", "venue", "published", "language", "work", "access", "accessed_on",
  "edition", "translators", "nationality", "volume", "issue", "first_page", "collection", "editors",
  "degree", "pattern", "version", "doi", "url", "local_reference", "file_sha256", "checks",
]);

// A field left blank in the ledger must not reappear as an empty string downstream, but null
// is meaningful: format.statusLabel === null hides the label on a final draft.
function prune(value) {
  if (Array.isArray(value)) return value.map(prune);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value)
      .filter(([, item]) => item !== "")
      .map(([key, item]) => [key, prune(item)]));
  }
  return value;
}

// paper.tex numbers nothing, so the ledger addresses claims by their position in the
// manuscript (C1 is the first claim). Numbering here decides the footnote order and the
// source order, and the ledger is remapped with the same maps.
function renumber(paper, sources) {
  const known = new Set(sources.map((source) => source.id));
  const order = [];
  const claimOf = new Map();
  const premises = [];
  let claim = 0;
  for (const section of paper.sections) {
    for (const parts of section.paragraphs) {
      for (const part of parts) {
        if (typeof part === "string" || !part.type) continue;
        claim++;
        claimOf.set(`C${claim}`, `C${claim}`);
        part.id = `C${claim}`;
        if (part.premises) premises.push(part);
        for (const entry of part.evidence ?? []) {
          if (!known.has(entry.source)) {
            throw new Error(`第 ${claim} 个论点引用了台账里不存在的来源 ${entry.source}`);
          }
          if (!order.includes(entry.source)) order.push(entry.source);
        }
      }
    }
  }
  for (const part of premises) {
    for (const id of part.premises) {
      if (!claimOf.has(id)) throw new Error(`前提 ${id} 在正文里不存在，正文共 ${claim} 个论点`);
    }
  }
  for (const source of sources) {
    if (!order.includes(source.id)) throw new Error(`来源 ${source.id} 没有被正文引用，请删除或补上引注`);
  }
  const sourceOf = new Map(order.map((id, i) => [id, `S${i + 1}`]));
  // Emit the sources in citation order so the array index matches the S number.
  const byId = new Map(sources.map((source) => [source.id, source]));
  sources.splice(0, sources.length, ...order.map((id) => byId.get(id)));
  for (const source of sources) source.id = sourceOf.get(source.id);
  for (const section of paper.sections) {
    for (const parts of section.paragraphs) {
      for (const part of parts) {
        if (typeof part === "string" || !part.type) continue;
        for (const entry of part.evidence ?? []) entry.source = sourceOf.get(entry.source);
      }
    }
  }
  return { claimOf, sourceOf };
}

function renumberAudit(audit, claimOf, sourceOf) {
  const sources = {};
  for (const [id, record] of Object.entries(audit.sources)) {
    const renamed = sourceOf.get(id);
    if (!renamed) continue;
    sources[renamed] = record;
  }
  const pinpoints = audit.pinpoints.map((pinpoint) => ({
    ...pinpoint,
    claim: claimOf.get(pinpoint.claim) ?? pinpoint.claim,
    source: sourceOf.get(pinpoint.source) ?? pinpoint.source,
    ...(pinpoint.outcome && sourceOf.get(pinpoint.outcome.source)
      ? { outcome: { ...pinpoint.outcome, source: sourceOf.get(pinpoint.outcome.source) } } : {}),
  }));
  return { ...audit, sources, pinpoints };
}

export function compile(taskDir, { out = "research.json", brief: briefName = "brief.json" } = {}) {
  const dir = resolve(taskDir);
  const texFile = join(dir, "paper.tex");
  if (!existsSync(texFile)) throw new Error(`找不到 ${texFile}`);
  const paper = parseTex(read(texFile), "paper.tex");

  const sources = parseSources(read(join(dir, "sources.md")), "sources.md");
  const audit = parseAudit(read(join(dir, "audit.md")), "audit.md");

  for (const source of sources) {
    for (const key of Object.keys(source)) {
      if (!SOURCE_KEYS.has(key)) throw new Error(`sources.md 的来源 ${source.id} 有未知字段 ${key}`);
    }
  }

  const briefFile = join(dir, briefName);
  if (!existsSync(briefFile)) throw new Error(`找不到 ${briefFile}`);
  const brief = readJson(briefFile);
  const expected = expectedSectionCount(brief.words);
  if (expected !== null && paper.sections.length !== expected) {
    throw new Error(`brief.json 的目标 ${brief.words} 字应有 ${expected} 个正文部分，paper.tex 实际为 ${paper.sections.length} 个`);
  }
  if (Array.isArray(brief.sections) && brief.sections.length !== paper.sections.length) {
    throw new Error(`brief.json 列了 ${brief.sections.length} 章，paper.tex 有 ${paper.sections.length} 章`);
  }
  for (const [i, section] of paper.sections.entries()) {
    const planned = brief.sections?.[i]?.heading;
    if (planned && planned !== section.heading) {
      throw new Error(`paper.tex 第 ${i + 1} 个标题「${section.heading}」与 brief.json 的「${planned}」不一致`);
    }
  }

  // Numbering runs before the audit is remapped, so the ledger may use provisional ids.
  const { claimOf, sourceOf } = renumber(paper, sources);

  const data = {
    title: paper.title,
    ...(paper.subtitle ? { subtitle: paper.subtitle } : {}),
    ...(paper.author ? { author: paper.author } : {}),
    abstract: paper.abstract,
    keywords: paper.keywords,
    research_question: paper.question ?? brief.question,
    thesis: paper.thesis ?? brief.thesis,
    thesis_claims: brief.thesis_claims ?? [],
    state: brief.state ?? "review",
    ...(brief.target_words == null ? { target_words: brief.words } : { target_words: brief.target_words }),
    ...(brief.format ? { format: brief.format } : {}),
    sections: paper.sections,
    sources,
    search_log: brief.search_log ?? [],
    limitations: brief.limitations ?? [],
    ...(brief.counterexample ? { counterexample: brief.counterexample } : {}),
  };

  const finalAudit = renumberAudit(audit, claimOf, sourceOf);
  return { data: prune(data), audit: finalAudit };
}

function main(args) {
  const taskDir = args.find((arg) => !arg.startsWith("--"));
  if (!taskDir) throw new Error("用法：node scripts/compile.mjs 任务目录 [--out research.json] [--brief brief.json]");
  const value = (name) => {
    const at = args.indexOf("--" + name);
    return at < 0 ? undefined : args[at + 1];
  };
  const out = value("out") ?? "research.json";
  const brief = value("brief") ?? "brief.json";
  const { data, audit } = compile(taskDir, { out, brief });
  const target = resolve(taskDir, out);
  writeFileSync(target, JSON.stringify(data, null, 2) + "\n", { flag: "wx" });
  const auditName = out.replace(/\.json$/u, "") + ".audit.json";
  writeFileSync(resolve(taskDir, auditName), JSON.stringify(audit, null, 2) + "\n", { flag: "wx" });
  const claims = data.sections.flatMap(({ paragraphs }) => paragraphs.flat())
    .filter((part) => typeof part === "object" && part.id).length;
  console.log(`${out}：${data.sections.length} 章、${claims} 个论点、${data.sources.length} 条来源；核验记录 ${auditName}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
