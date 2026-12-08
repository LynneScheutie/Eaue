import { legalCitation } from "./legal-citation.mjs";
import {
  AlignmentType, Document, ExternalHyperlink, FootnoteReferenceRun, HeadingLevel, Packer, Paragraph, TextRun,
} from "../vendor/docx.mjs";
import { ACCESS, fullTitle, RELATION } from "./evidence.mjs";
import { LAYOUT_NOTICE } from "./paper-snapshot.mjs";

const CENTER = AlignmentType.CENTER;
export const DEFAULT_FONT = { darwin: "Songti SC", win32: "SimSun" }[process.platform] ?? "Noto Serif CJK SC";
export const LATIN_FONT = "Times New Roman";

function link(label, url) {
  return new ExternalHyperlink({
    link: url,
    children: [new TextRun({ text: label, style: "Hyperlink" })],
  });
}

function legalRuns(source, locator) {
  const line = legalCitation(source, locator);
  const at = source.language === "en" ? line.indexOf(source.title, source.authors.length) : -1;
  if (at < 0) return [new TextRun(line)];
  return [new TextRun(line.slice(0, at)), new TextRun({ text: source.title, italics: true }),
    new TextRun(line.slice(at + source.title.length))];
}

function sourceRuns(source, locator, locatorUrl, index, verificationNote) {
  if (source.kind) {
    const runs = [new TextRun("[" + source.id + "] "), ...legalRuns(source, locator)];
    if (verificationNote) runs.push(new TextRun("（核对记录：" + verificationNote + "）"));
    const url = locatorUrl || source.url;
    if (url) runs.push(new TextRun(" "), link("查看出处", url));
    return runs;
  }
  const pieces = [`[${source.id}]`, source.citation, locator];
  if (source.doi) pieces.push(`DOI ${source.doi}`);
  if (source.localReference) pieces.push(source.localReference);
  if (source.access === "abstract") pieces.push(ACCESS.abstract);
  const runs = [new TextRun(pieces.filter(Boolean).join("，"))];
  const url = locatorUrl || source.url;
  if (url) runs.push(new TextRun(" "), link("查看出处", url));
  if (index !== undefined) runs.push(new TextRun("。"));
  return runs;
}

function submissionSourceRuns(source, { locator, includeResearchDetails = false } = {}) {
  if (source.kind) return legalRuns(source, locator);
  if (includeResearchDetails) {
    const details = [source.citation, source.doi && `DOI ${source.doi}`, source.localReference,
      locator, source.access === "abstract" && ACCESS.abstract].filter(Boolean).join("，");
    return [new TextRun(`${details}。`)];
  }

  const versionSuffix = `，${source.version}`;
  const citation = source.version && source.citation.endsWith(versionSuffix)
    ? source.citation.slice(0, -versionSuffix.length)
    : source.citation;
  const details = [citation.replace(/[。.]$/u, ""), source.doi && `DOI ${source.doi}`,
    !source.url && source.localReference, locator].filter(Boolean).join("，");
  return [new TextRun(/[。.!?！？][”’]?$/u.test(details) ? details : `${details}。`)];
}

function submissionNote(claim, claims, includeResearchDetails) {
  const children = [new TextRun(" ")];
  if (claim.premises.length && (includeResearchDetails || !claim.evidence.length || claim.evidence[0]?.source.kind)) {
    const numbers = claim.premises.map((id) => claims.get(id).footnote).join("、");
    children.push(new TextRun(`参见本文脚注 ${numbers}。`));
  }
  for (const [index, { source, locator }] of claim.evidence.entries()) {
    if (!includeResearchDetails && index > 0) children.push(new TextRun(" "));
    if (source.kind && claim.type !== "quote") {
      children.push(new TextRun(source.language === "zh" ? "参见" : "参见 "));
    }
    children.push(...submissionSourceRuns(source, { locator, includeResearchDetails }));
  }
  return { children: [new Paragraph({ style: "FootnoteText", children })] };
}

function note(claim, claims) {
  const last = claims.get(claim.premises.at(-1));
  const label = last ? ` 作者推论，前提 ${claim.premises.join("、")}（脚注 ${last.footnote}）。` : " ";
  const children = [new TextRun(` [${claim.id}]${label}`)];
  for (const [index, entry] of claim.evidence.entries()) {
    children.push(new TextRun(`${RELATION[entry.relation]} `));
    if (entry.source.kind && claim.type !== "quote") children.push(new TextRun("参见"));
    children.push(...sourceRuns(entry.source, entry.locator, entry.url, index, entry.verification_note));
  }
  return { children: [new Paragraph({ style: "FootnoteText", children })] };
}

function paragraph(parts) {
  const children = [];
  for (const part of parts) {
    children.push(new TextRun(part.text));
    if (part.footnote) children.push(new FootnoteReferenceRun(part.footnote));
  }
  return new Paragraph({ indent: { firstLine: 480 }, children });
}

function front(label, value, size) {
  return new Paragraph({
    indent: { firstLine: 480 },
    spacing: { line: 280, after: 100 },
    children: [
      new TextRun({ text: label, bold: true, size }),
      new TextRun({ text: value, size }),
    ],
  });
}

export function renderDocx(paper, eastAsia, { submission = false, legacy = false, includeResearchDetails = false } = {}) {
  const { abstractLabel, keywordLabel, keywordSeparator, limitationsHeading } = paper.format;
  const statusLabel = submission ? (paper.state === "review" ? "论文审阅稿" : null) : paper.format.statusLabel;
  // The submission version carries no research limitations; they belong to the research version.
  const limitations = submission ? [] : paper.limitations;
  const font = { ascii: LATIN_FONT, hAnsi: LATIN_FONT, eastAsia };
  const target = paper.targetWords === null ? "" : `；目标 ${paper.targetWords} 字`;
  const count = `正文 ${paper.bodyCount} 字（不含标题与参考文献${target}）`;
  const children = [
    new Paragraph({ alignment: CENTER, heading: HeadingLevel.TITLE, keepNext: true, text: paper.title }),
  ];
  if (paper.subtitle) {
    children.push(new Paragraph({
      alignment: CENTER, keepNext: true, children: [new TextRun({ text: paper.subtitle, size: 29 })],
    }));
  }
  if (!legacy) {
    children.push(new Paragraph({
      alignment: CENTER, keepNext: true,
      children: [new TextRun({ text: paper.author || "作者（待填写）", size: 28, bold: true })],
    }));
  }
  if (statusLabel !== null) {
    children.push(new Paragraph({
      alignment: CENTER, keepNext: true, children: [new TextRun({ text: statusLabel, size: 21, color: "595959" })],
    }));
  }
  const frontSize = legacy ? 21 : 24;
  children.push(front(abstractLabel, paper.abstract, frontSize),
    front(keywordLabel, paper.keywords.join(keywordSeparator), frontSize));
  for (const [index, section] of paper.sections.entries()) {
    const bold = paper.counterexample && index === 6 ? true : undefined;
    children.push(new Paragraph({
      heading: HeadingLevel.HEADING_1, children: [new TextRun({ text: section.heading, bold })],
    }));
    for (const content of section.paragraphs) children.push(paragraph(content));
  }
  // Bibliography numbering is independent of the continuous Word footnote numbers.
  const ordered = [...new Set([...paper.claims.values()].flatMap((claim) =>
    claim.evidence.map((entry) => entry.source.id)))]
    .sort((left, right) => Number(left.slice(1)) - Number(right.slice(1)));
  const bibliography = new Map(ordered.map((id, index) => [id, index + 1]));
  if (ordered.length) {
    children.push(new Paragraph({ heading: HeadingLevel.HEADING_1, text: "参考文献" }));
    for (const id of ordered) {
      const source = paper.sources.get(id);
      const runs = submission
        ? [new TextRun(`【${bibliography.get(id)}】`), ...submissionSourceRuns(source, { includeResearchDetails })]
        : sourceRuns(source);
      children.push(new Paragraph({ style: legacy ? undefined : "EaueBibliography", children: runs }));
    }
  }
  if (limitations.length) {
    children.push(new Paragraph({ heading: HeadingLevel.HEADING_1, text: limitationsHeading }));
    for (const limit of limitations) children.push(new Paragraph(limit));
  }
  if (!submission) {
    children.push(new Paragraph({
      alignment: AlignmentType.RIGHT,
      spacing: { before: 240 },
      children: [new TextRun({ text: count, size: 18, color: "808080" })],
    }));
  }
  const renderNote = submission
    ? (claim, claims) => submissionNote(claim, claims, includeResearchDetails)
    : note;
  const footnotes = Object.fromEntries(Array.from(paper.claims.values(), (claim) => [claim.footnote, renderNote(claim, paper.claims)]));
  const document = new Document({
    title: fullTitle(paper),
    subject: statusLabel ?? undefined,
    styles: {
      paragraphStyles: legacy ? [] : [{ id: "EaueBibliography", name: "Bibliography", basedOn: "Normal", run: { size: 21 } }],
      default: {
        document: {
          run: { font, size: 24, language: { value: "zh-CN", eastAsia: "zh-CN" } },
          paragraph: { spacing: { line: 280, after: 120 } },
        },
        title: { run: { font, size: legacy ? 36 : 32, bold: legacy ? undefined : true, color: "000000" } },
        heading1: {
          run: { font, size: legacy ? 30 : 24, bold: true, color: "000000" },
          paragraph: { keepNext: true, spacing: { before: 280, after: 100 } },
        },
        footnoteReference: { run: { superScript: true } },
        footnoteText: { run: { size: legacy ? 20 : 21 }, paragraph: { spacing: { line: 240, after: 60 } } },
      },
    },
    footnotes,
    sections: [{
      properties: {
        footnotePosition: "pageBottom",
        page: {
          size: { width: 11906, height: 16838 },
          margin: { top: 1417, bottom: 1417, left: 1417, right: 1417 },
        },
      },
      children,
    }],
  });
  return Packer.compiler.compile(document).generateAsync({ type: "nodebuffer", compression: "STORE" });
}
