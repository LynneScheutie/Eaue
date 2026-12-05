import { createHash, randomInt } from "node:crypto";

export const hash = (s) => createHash("sha256").update(s, "utf8").digest("hex");
const segmenter = new Intl.Segmenter("zh", { granularity: "grapheme" });

function seededIndex(seed, domain) {
  let counter = 0;
  return (limit) => {
    const ceiling = 2 ** 32 - ((2 ** 32) % limit);
    while (true) {
      const bytes = createHash("sha256").update(JSON.stringify([domain, seed, counter++])).digest();
      const value = bytes.readUInt32BE();
      if (value < ceiling) return value % limit;
    }
  };
}

function shuffle(values, index) {
  const order = [...values];
  for (let i = order.length - 1; i > 0; i--) {
    const j = index(i + 1);
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

export function chooseTopic(candidates) {
  if (!Array.isArray(candidates) || candidates.length !== 20 ||
      candidates.some((t) => typeof t !== "string" || !t.trim() || /[\r\n]/u.test(t)) ||
      new Set(candidates.map((t) => t.trim().normalize("NFKC"))).size !== 20) {
    throw new Error("需要 20 个不同且非空的单行候选题目");
  }
  return candidates[randomInt(20)].trim();
}

export function bodyParagraphs(paper) {
  return paper.sections.flatMap(({ paragraphs }, section) =>
    paragraphs.flatMap((parts, paragraph) =>
      parts.some((part) => (typeof part === "string" ? part : part.text)?.trim())
        ? [{ section, paragraph, parts }] : []));
}

export function makeSample(paper, oldSeed = randomInt(2 ** 20)) {
  if (typeof paper.title !== "string" || !paper.title.trim()) throw new Error("缺少正式题目");
  if (!Number.isInteger(oldSeed) || oldSeed < 0 || oldSeed >= 2 ** 20) throw new Error("旧种子须为 20-bit 整数");
  const title = paper.subtitle ? paper.title + "——" + paper.subtitle : paper.title;
  const shuffledTitle = shuffle(Array.from(segmenter.segment(title), ({ segment }) => segment),
    seededIndex(oldSeed, "eaue-title-v1")).join("");
  const newSeed = hash(shuffledTitle);
  const paragraphs = bodyParagraphs(paper);
  if (!paragraphs.length) throw new Error("没有可抽样的正文自然段");
  const indices = shuffle(paragraphs.map((_, i) => i), seededIndex(newSeed, "eaue-paragraph-v1"));
  const selected = indices.slice(0, Math.max(1, Math.round(paragraphs.length * 0.4))).sort((a, b) => a - b);
  return {
    algorithm: "eaue-v1",
    title, oldSeed, shuffledTitle, newSeed, paragraphCount: paragraphs.length,
    snapshot: hash(JSON.stringify(paragraphs)),
    paragraphs: selected.map((i) => {
      const { section, paragraph } = paragraphs[i];
      return { number: i + 1, section, paragraph };
    }),
  };
}

// Protect quoted spans and literal numbers in editable fragments. Claim metadata and sources are never patched.
const literals = /「[^」]*」|『[^』]*』|“[^”]*”|‘[^’]*’|《[^》]*》|"[^"\n]*"|\bhttps?:\/\/[^\s<>]+|[+-]?\d+(?:[.,:/–-]\d+)*(?:[%％])?/gu;
const protectedText = (value) => value.match(literals) ?? [];

export function applyProsePatch(paper, edits, sample = null) {
  if (!Array.isArray(edits)) throw new Error("语言修改须为 JSON 数组");
  const result = structuredClone(paper);
  const allowed = sample ? new Set(sample.paragraphs.map(({ section, paragraph }) => section + "/" + paragraph)) : null;
  if (sample && hash(JSON.stringify(bodyParagraphs(paper))) !== sample.snapshot) {
    throw new Error("正文已变更，抽样须针对当前稿重新生成");
  }
  const seen = new Set();
  for (const { section, paragraph, fragment, text } of edits) {
    const id = [section, paragraph, fragment].join("/");
    const parts = result.sections[section]?.paragraphs[paragraph];
    const part = parts?.[fragment];
    if (![section, paragraph, fragment].every((n) => Number.isSafeInteger(n) && n >= 0) ||
        seen.has(id) || (allowed && !allowed.has(section + "/" + paragraph)) ||
        part == null || part.type === "quote" || typeof text !== "string" || !text.trim() || /[\r\n]/u.test(text)) {
      throw new Error("越界、重复或试图改写直接引文的片段 " + id);
    }
    const original = typeof part === "string" ? part : part.text;
    if (JSON.stringify(protectedText(original)) !== JSON.stringify(protectedText(text))) {
      throw new Error("引文、书名、链接或数字发生变化 " + id);
    }
    seen.add(id);
    if (typeof part === "string") parts[fragment] = text;
    else part.text = text;
  }
  return result;
}

export function seedMarkdown(samples) {
  return ["# 抽样种子", ...samples.map((sample, i) => [
    "## 第 " + (i + 1) + " 轮",
    "- 旧种子（20-bit 二进制） " + sample.oldSeed.toString(2).padStart(20, "0"),
    "- 旧种子（十进制） " + sample.oldSeed,
    "- 新种子（SHA-256） " + sample.newSeed,
    "- 正式题目 " + JSON.stringify(sample.title),
    "- 打乱后的题目副本 " + JSON.stringify(sample.shuffledTitle),
    "- 正文自然段总数 " + sample.paragraphCount,
    "- 抽中自然段编号 " + (sample.paragraphs.map(({ number }) => number).join("、") || "无"),
    "- 抽样前正文快照 SHA-256 " + sample.snapshot,
  ].join("\n"))].join("\n\n") + "\n";
}
