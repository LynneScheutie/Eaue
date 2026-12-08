import {
  AlignmentType, Document, Footer, ImportedXmlComponent, PageNumber, Packer, Paragraph, TextRun,
} from "../vendor/docx.mjs";

const LATIN = "Times New Roman";
const CENTER = AlignmentType.CENTER;
const mac = process.platform === "darwin";

const FONTS = {
  zh: { body: mac ? "Songti SC" : "SimSun", title: mac ? "Heiti SC" : "SimHei" },
  ja: { body: mac ? "Hiragino Mincho ProN" : "Yu Mincho", title: mac ? "Hiragino Sans" : "Yu Gothic" },
  ko: { body: mac ? "Apple SD Gothic Neo" : "Malgun Gothic", title: mac ? "Apple SD Gothic Neo" : "Malgun Gothic" },
  en: { body: LATIN, title: LATIN },
};

const fontOf = (family) => ({ ascii: LATIN, hAnsi: LATIN, cs: LATIN, eastAsia: family });

function firstLine(paragraph) {
  paragraph.properties.push(new ImportedXmlComponent("w:ind", { "w:firstLineChars": 200, "w:firstLine": 480 }));
  return paragraph;
}

export async function renderDocx(article, { byline = "", largePrint = false } = {}) {
  const fonts = FONTS[article.language] ?? FONTS.zh;
  const bodyFont = fontOf(fonts.body);
  const titleFont = fontOf(fonts.title);
  const textRun = (text, { size = 24, bold = false, family } = {}) => new TextRun({
    text, size, bold, font: family ? fontOf(family) : bodyFont,
  });
  const noteRun = (number, size) => new TextRun({
    text: String(number), superScript: true, size, font: bodyFont,
  });

  const size = largePrint ? 28 : 24;
  const line = largePrint ? 480 : 360;
  const index = new Map(article.citations.map((record) => [record.id + "|" + record.locator, record.n]));
  const children = [];

  const partsToRuns = (parts, runSize) => parts.map((part) => (part.cite
    ? noteRun(index.get(part.cite.id + "|" + part.cite.locator), Math.max(16, runSize - 6))
    : textRun(part.text, { size: runSize })));

  children.push(new Paragraph({
    alignment: CENTER,
    spacing: { before: 0, after: 120, line: 360, lineRule: "auto" },
    children: [textRun(article.title, { size: 44, bold: true, family: fonts.title })],
  }));
  if (article.subtitle) {
    children.push(new Paragraph({
      alignment: CENTER,
      spacing: { before: 0, after: 120, line: 360, lineRule: "auto" },
      children: [textRun(article.subtitle, { size: 28, family: fonts.title })],
    }));
  }
  if (byline) {
    children.push(new Paragraph({
      alignment: CENTER,
      spacing: { before: 0, after: 240, line: 360, lineRule: "auto" },
      children: [textRun(byline, { size: 21 })],
    }));
  }

  for (const section of article.sections) {
    children.push(new Paragraph({
      spacing: { before: 240, after: 120, line: 360, lineRule: "auto" },
      keepNext: true,
      children: [textRun(section.heading + (section.kicker ? "（" + section.kicker + "）" : ""), { size: 30, bold: true, family: fonts.title })],
    }));
    for (const block of section.blocks) {
      if (block.type === "list") {
        for (const parts of block.segments) {
          children.push(new Paragraph({
            children: [textRun("· ", { size }), ...partsToRuns(parts, size)],
            indent: { left: 480, hanging: 240 },
            spacing: { before: 0, after: 0, line, lineRule: "auto" },
          }));
        }
      } else if (block.type === "quote") {
        children.push(new Paragraph({
          children: partsToRuns(block.segments[0], 21),
          indent: { left: 480, right: 480 },
          spacing: { before: 120, after: 120, line: 360, lineRule: "auto" },
        }));
      } else {
        children.push(firstLine(new Paragraph({
          children: partsToRuns(block.segments[0], size),
          spacing: { before: 0, after: 0, line, lineRule: "auto" },
        })));
      }
    }
  }

  if (article.citations.length) {
    children.push(new Paragraph({
      spacing: { before: 360, after: 120, line: 360, lineRule: "auto" },
      keepNext: true,
      children: [textRun("注释", { size: 24, bold: true, family: fonts.title })],
    }));
    for (const record of article.citations) {
      children.push(new Paragraph({
        children: [textRun(`［${record.n}］${record.note}`, { size: 21 })],
        indent: { left: 420, hanging: 420 },
        spacing: { before: 0, after: 60, line: 280, lineRule: "auto" },
      }));
    }
  }

  const footer = new Footer({
    children: [new Paragraph({
      alignment: CENTER,
      children: [new TextRun({ children: [PageNumber.CURRENT], font: bodyFont, size: 18 })],
    })],
  });

  const document = new Document({
    creator: byline || article.author || "",
    title: article.title,
    sections: [{
      properties: {
        page: {
          size: { width: 11906, height: 16838 },
          margin: { top: 1440, right: 1417, bottom: 1440, left: 1417 },
        },
      },
      footers: { default: footer },
      children,
    }],
  });
  return Packer.toBuffer(document);
}