import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, extname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import {
  AlignmentType, Document, FootnoteReferenceRun, HeadingLevel, Packer, Paragraph, TextRun,
} from "../vendor/docx.mjs";

const NOTE = /\[\[FN:([1-9][0-9]*)\]\]/gu;
const HAN = "[\\p{Unified_Ideograph}〇]";
const COUNTABLE = new RegExp(`${HAN}|(?:(?!${HAN})[\\p{L}\\p{N}])+`, "gu");
const DEFAULT_FONT = { darwin: "Songti SC", win32: "SimSun" }[process.platform] ?? "Noto Serif CJK SC";
const LABEL = "课程论文终稿";

function text(value, field, allowNotes = false) {
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`${field} 必须为非空字符串`);
  }
  const content = value.trim();
  if ((allowNotes ? content.replace(NOTE, "") : content).includes("[[FN")) {
    throw new Error(`${field} 含有无效的脚注标记`);
  }
  return content;
}

function texts(value, field, { allowEmpty = false, allowNotes = false } = {}) {
  if (!Array.isArray(value) || (!value.length && !allowEmpty)) {
    throw new Error(`${field} 必须为字符串数组${allowEmpty ? "" : "且至少包含一项"}`);
  }
  return value.map((item, index) => text(item, `${field}[${index + 1}]`, allowNotes));
}

function selectedTitle(data) {
  if ("title" in data) return text(data.title, "title");
  const candidates = texts(data.candidates, "candidates");
  if (candidates.length !== 20 || new Set(candidates).size !== 20) {
    throw new Error("candidates 必须包含 20 个不同题目");
  }
  if (!Number.isInteger(data.selected) || data.selected < 1 || data.selected > 20) {
    throw new Error("selected 必须是 1 至 20 的整数");
  }
  return candidates[data.selected - 1];
}

function readPaper(input) {
  const data = JSON.parse(readFileSync(input, "utf8").replace(/^\uFEFF/u, ""));
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("草稿数据必须是 JSON 对象");
  }
  if (!Number.isSafeInteger(data.target_words) || data.target_words < 1) {
    throw new Error("target_words 必须是正整数");
  }
  if (!Array.isArray(data.sections) || !data.sections.length) {
    throw new Error("sections 必须是非空数组");
  }
  const sections = data.sections.map((section, index) => {
    const field = `sections[${index + 1}]`;
    return {
      heading: text(section?.heading, `${field}.heading`),
      paragraphs: texts(section?.paragraphs, `${field}.paragraphs`, { allowNotes: true }),
    };
  });
  const footnotes = texts(data.footnotes, "footnotes", { allowEmpty: true });
  const paragraphs = sections.flatMap((section) => section.paragraphs);
  const markers = paragraphs.flatMap((content) => Array.from(content.matchAll(NOTE), (item) => item[1]));
  if (markers.length !== footnotes.length || markers.some((id, index) => id !== String(index + 1))) {
    throw new Error("正文脚注标记必须按顺序从 1 开始，且与 footnotes 逐条对应");
  }
  const bodyCount = paragraphs.reduce(
    (count, content) => count + (content.replace(NOTE, "").match(COUNTABLE)?.length ?? 0),
    0,
  );
  return {
    title: selectedTitle(data),
    targetWords: data.target_words,
    bodyCount,
    sections,
    footnotes,
    limitations: texts(data.limitations, "limitations", { allowEmpty: true }),
  };
}

function bodyParagraph(content) {
  const runs = [];
  let start = 0;
  for (const match of content.matchAll(NOTE)) {
    if (match.index > start) runs.push(new TextRun(content.slice(start, match.index)));
    runs.push(new FootnoteReferenceRun(Number(match[1])));
    start = match.index + match[0].length;
  }
  if (start < content.length) runs.push(new TextRun(content.slice(start)));
  return new Paragraph({ indent: { firstLine: 480 }, children: runs });
}

function makeDocument(paper, eastAsia) {
  const center = AlignmentType.CENTER;
  const count = `正文 ${paper.bodyCount} 字（目标 ${paper.targetWords} 字）`;
  const children = [
    new Paragraph({ alignment: center, keepNext: true, children: [new TextRun({ text: LABEL, bold: true })] }),
    new Paragraph({ alignment: center, heading: HeadingLevel.TITLE, keepNext: true, text: paper.title }),
    new Paragraph({ alignment: center, keepNext: true, text: count }),
  ];
  for (const section of paper.sections) {
    children.push(new Paragraph({ heading: HeadingLevel.HEADING_1, text: section.heading }));
    children.push(...section.paragraphs.map(bodyParagraph));
  }
  if (paper.limitations.length) {
    children.push(new Paragraph({ heading: HeadingLevel.HEADING_1, text: "资料局限与待核事项" }));
    children.push(...paper.limitations.map((content) => new Paragraph(content)));
  }
  return new Document({
    title: paper.title,
    subject: LABEL,
    styles: { default: {
      document: {
        run: {
          font: { ascii: "Times New Roman", hAnsi: "Times New Roman", eastAsia },
          size: 24,
          language: { value: "zh-CN", eastAsia: "zh-CN" },
        },
        paragraph: { spacing: { line: 300, after: 120 } },
      },
      title: { run: { size: 36, color: "000000" } },
      heading1: {
        run: { size: 30, bold: true, color: "000000" },
        paragraph: { keepNext: true, spacing: { before: 280, after: 100 } },
      },
      footnoteReference: { run: { superScript: true } },
      footnoteText: { run: { size: 20 }, paragraph: { spacing: { line: 240, after: 60 } } },
    } },
    footnotes: Object.fromEntries(paper.footnotes.map((content, index) => [
      index + 1, { children: [new Paragraph({
        style: "FootnoteText",
        children: [new TextRun(` ${content}`)],
      })] },
    ])),
    sections: [{
      properties: { page: {
        size: { width: 11906, height: 16838 },
        margin: { top: 1417, bottom: 1417, left: 1417, right: 1417 },
      } },
      children,
    }],
  });
}

async function main() {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: { "east-asian-font": { type: "string", default: DEFAULT_FONT } },
  });
  const [input, output] = positionals;
  if (positionals.length !== 2 || extname(output).toLowerCase() !== ".docx") {
    throw new Error("用法：node scripts/make-docx.mjs paper.json output.docx");
  }
  const paper = readPaper(input);
  const buffer = await Packer.toBuffer(makeDocument(paper, values["east-asian-font"]));
  const directory = dirname(resolve(output));
  mkdirSync(directory, { recursive: true });
  const stage = mkdtempSync(join(directory, ".eaue-"));
  try {
    const path = join(stage, "paper.docx");
    writeFileSync(path, buffer);
    renameSync(path, resolve(output));
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
  console.log(`正文 ${paper.bodyCount} 字（目标 ${paper.targetWords} 字），原生脚注 ${paper.footnotes.length} 条`);
}

try {
  await main();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
