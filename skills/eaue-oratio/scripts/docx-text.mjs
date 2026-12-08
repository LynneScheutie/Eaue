import { OOXMLZip } from "../vendor/docx.mjs";

const ENTITIES = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": "\"", "&apos;": "'" };
const decode = (text) => text.replace(/&(amp|lt|gt|quot|apos);/gu, (entity) => ENTITIES[entity]);

export async function readDocxText(buffer) {
  const zip = await OOXMLZip.loadAsync(buffer);
  const file = zip.file("word/document.xml");
  if (!file) throw new Error("Word 文件缺少 document.xml");
  const xml = await file.async("string");
  const paragraphs = [];
  for (const match of xml.matchAll(/<w:p[ >][\s\S]*?<\/w:p>/gu)) {
    const text = [...match[0].matchAll(/<w:t[^>]*>([\s\S]*?)<\/w:t>/gu)].map((part) => decode(part[1])).join("");
    if (text.trim()) paragraphs.push(text);
  }
  return { paragraphs };
}