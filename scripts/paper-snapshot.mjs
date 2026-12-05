import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const skillFile = (path) => new URL(`../${path}`, import.meta.url);
export const SCRIPT_VERSION = JSON.parse(readFileSync(skillFile("package.json"), "utf8")).version;
export const LAYOUT_NOTICE = "未逐页核对版面。";

export function submissionFilename(paper) {
  const title = paper.title.replace(/[\\/:*?"<>|]/gu, "_").trim();
  if (!title) throw new Error("文章题目不能为空，无法生成提交版文件名");
  return `${title}.docx`;
}

export function sha256(data) {
  return createHash("sha256").update(data).digest("hex");
}

// Rebuild if the public input, renderer, fonts, either package, or either text digest changed.
export function outputFingerprint(manifest, word, submission) {
  return sha256(JSON.stringify([
    manifest.schema_version, manifest.paper_sha256, manifest.script_sha256, manifest.fonts,
    manifest.word_text_sha256, manifest.submission_word_text_sha256, sha256(word), sha256(submission),
  ]));
}

export function matchesOutput(dir, manifest, paper = null) {
  return manifest.schema_version === 5 && Boolean(manifest.output_sha256) &&
    manifest.output_sha256 === outputFingerprint(manifest,
      readFileSync(join(dir, "论文.docx")), readFileSync(join(dir, submissionFilename(paper ?? { title: manifest.title }))));
}

export function scriptHash() {
  const files = [
    "package.json", "scripts/build-paper.mjs", "scripts/check-drift.mjs", "scripts/docx-text.mjs", "scripts/evidence.mjs", "scripts/legal-citation.mjs", "scripts/paper-snapshot.mjs",
    "scripts/render-docx.mjs", "scripts/render-map.mjs", "scripts/verify-sources.mjs",
    "assets/map.css", "assets/map.js", "vendor/docx.mjs",
  ];
  return sha256(JSON.stringify(files.map((file) => [file, sha256(readFileSync(skillFile(file)))])));
}

function sourceSnapshot(source) {
  return {
    id: source.id, authors: source.authors, title: source.title, access: source.access, accessed_on: source.checkedOn,
    venue: source.venue || undefined, published: source.published || undefined, version: source.version || undefined,
    kind: source.kind, work: source.work, language: source.language, edition: source.edition,
    translators: source.translators, nationality: source.nationality, local_check: source.local_check,
    volume: source.volume, issue: source.issue, first_page: source.first_page, collection: source.collection,
    editors: source.editors, degree: source.degree, pattern: source.pattern,
    citation: source.citation, url: source.url || undefined, doi: source.doi || undefined,
    local_reference: source.localReference || undefined, file_sha256: source.fileHash || undefined,
    checks: source.checks.map(({ doi, year, ...check }) => ({ ...check, doi: doi || undefined, year: year || undefined })),
    news: source.news && {
      channel: source.news.channel, publisher: source.news.publisher, official_url: source.news.officialUrl, identity: source.news.identity,
    },
  };
}

function partSnapshot(part) {
  if (!part.id) return part.text;
  return {
    id: part.id, type: part.type, text: part.text,
    label: part.label === part.text.trim() ? undefined : part.label,
    premises: part.premises.length ? part.premises : undefined,
    evidence: part.evidence.length ? part.evidence.map(({ source, url, ...entry }) => ({
      ...entry, source: source.id, url: url || undefined,
    })) : undefined,
  };
}

export function paperSnapshot(paper) {
  return {
    title: paper.title, subtitle: paper.subtitle || undefined, author: paper.author || undefined,
    state: paper.state, format: paper.format,
    abstract: paper.abstract, keywords: paper.keywords, target_words: paper.targetWords,
    research_question: paper.question, thesis: paper.thesis, thesis_claims: paper.thesisClaims,
    counterexample: paper.counterexample ?? undefined, limitations: paper.limitations,
    sections: paper.sections.map(({ heading, paragraphs }) => ({
      heading, paragraphs: paragraphs.map((parts) => parts.map(partSnapshot)),
    })),
    sources: Array.from(paper.sources.values(), sourceSnapshot),
    search_log: paper.searchLog.map(({ url, ...record }) => ({ ...record, url: url || undefined })),
  };
}
