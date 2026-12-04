import { OOXMLZip, parseOOXML } from "../vendor/docx.mjs";

const wordNamespaces = new Set([
  "http://schemas.openxmlformats.org/wordprocessingml/2006/main",
  "http://purl.oclc.org/ooxml/wordprocessingml/main",
]);

function wordTree(xml) {
  const tree = parseOOXML(xml);
  const root = tree.elements.find(({ type }) => type === "element");
  const namespaceNames = Object.entries(root?.attributes ?? {})
    .filter(([name, value]) => (name === "xmlns" || name.startsWith("xmlns:")) && wordNamespaces.has(value))
    .map(([name]) => name === "xmlns" ? "" : name.slice(6) + ":");
  if (!namespaceNames.length) throw new Error("WordprocessingML の名前空間が見つかりません");
  const named = (node, name) => node.type === "element" && namespaceNames.some((ns) => node.name === ns + name);
  const omitted = (node) => named(node, "del") || named(node, "moveFrom");

  function paragraphs(element) {
    const result = [];
    function visit(node) {
      if (omitted(node)) return;
      if (named(node, "p")) result.push(inlineText(node));
      for (const child of node.elements ?? []) visit(child);
    }
    function inlineText(node) {
      return (node.elements ?? []).map((child) => {
        if (omitted(child) || named(child, "p")) return "";
        if (named(child, "t")) return (child.elements ?? []).map((t) => t.text ?? t.cdata ?? "").join("");
        if (named(child, "tab")) return "\t";
        if (named(child, "cr")) return "\n";
        if (named(child, "br")) {
          const pageOrColumn = namespaceNames.some((ns) => ["page", "column"].includes(child.attributes?.[ns + "type"]));
          return pageOrColumn ? "" : "\n";
        }
        if (named(child, "noBreakHyphen")) return "\u2011";
        if (named(child, "softHyphen")) return "\u00ad";
        return inlineText(child);
      }).join("");
    }
    if (element) visit(element);
    return result;
  }
  function attribute(node, name) {
    return namespaceNames.map((ns) => node.attributes?.[ns + name]).find((value) => value !== undefined);
  }
  return { root, named, paragraphs, attribute };
}

export async function readDocxText(buffer) {
  const zip = await OOXMLZip.loadAsync(buffer);
  const main = zip.file("word/document.xml");
  if (!main) throw new Error("DOCX に word/document.xml がありません");
  const document = wordTree(await main.async("string"));
  const body = document.root.elements?.find((node) => document.named(node, "body"));
  if (!body) throw new Error("DOCX に本文がありません");
  const footnotes = {};
  const notes = zip.file("word/footnotes.xml");
  if (notes) {
    const noteTree = wordTree(await notes.async("string"));
    for (const node of noteTree.root.elements ?? []) {
      if (!noteTree.named(node, "footnote")) continue;
      const id = Number(noteTree.attribute(node, "id"));
      if (id > 0) footnotes[id] = noteTree.paragraphs(node);
    }
  }
  return { paragraphs: document.paragraphs(body), footnotes };
}

// Only for unmodified packages made by renderDocx. Edited Word documents use the namespace-aware reader above.
const entities = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
function generatedParagraphs(xml) {
  const paragraphs = [];
  for (const [, content] of xml.matchAll(/<w:p>([\s\S]*?)<\/w:p>/gu)) {
    let text = "";
    for (const [, value] of content.matchAll(/<w:t xml:space="preserve">([^<]*)<\/w:t>/gu)) {
      text += value.replace(/&(amp|lt|gt|quot|apos);/gu, (_, name) => entities[name]);
    }
    paragraphs.push(text);
  }
  return paragraphs;
}

export async function readGeneratedText(buffer) {
  const zip = await OOXMLZip.loadAsync(buffer);
  const [body, notes] = await Promise.all(["word/document.xml", "word/footnotes.xml"].map((file) => zip.file(file).async("string")));
  // Fall back on any structure outside the small subset emitted by our paragraph and footnote builders.
  const unexpected = /<w:(?:tab|br|cr|del|moveFrom|softHyphen|noBreakHyphen)\b|<w:p[ /]|<w:t(?=[ >])(?! xml:space="preserve">)|<!\[CDATA\[|&#/u;
  if (unexpected.test(body) || unexpected.test(notes) || !body.includes("<w:body>")) return readDocxText(buffer);
  const footnotes = {};
  for (const [, id, content] of notes.matchAll(/<w:footnote w:id="([1-9]\d*)">([\s\S]*?)<\/w:footnote>/gu)) {
    footnotes[id] = generatedParagraphs(content);
  }
  return { paragraphs: generatedParagraphs(body), footnotes };
}
