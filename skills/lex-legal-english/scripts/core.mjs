// lex-legal-english 核心解析、校验与渲染逻辑。
// 只用 node: 内置模块；不联网；不依赖当前工作目录。
import { readFileSync } from "node:fs";
import { join } from "node:path";

const KINDS = new Set([
  "statute",
  "judicial_interpretation",
  "case",
  "book",
  "journal",
  "web",
  "report",
  "other",
]);
const STATUSES = new Set(["verified", "unverified", "not_found"]);
const MODES = new Set([
  "analyze",
  "translate-en-zh",
  "translate-zh-en",
  "writing",
  "review",
]);
const DOC_TYPES = new Set(["memo", "essay", "letter"]);
const ERR_CATS = new Set(["语法", "搭配", "术语", "语气", "结构"]);

const CITATION_RE = /\[S(\d+)@([^\]]*)\]/g;

function capture(text, name) {
  const re = new RegExp(`\\\\${name}\\{([^{}]*)\\}`);
  const m = text.match(re);
  return m ? m[1].trim() : "";
}

// 归一化：去空白换行、剔除全半角标点、英文小写。用于片段匹配与译名雷同判定。
export function normalize(s) {
  return s
    .replace(/[\s　]+/g, "")
    .toLowerCase()
    .replace(/[，。；：、！？“”‘’（）《》〈〉「」【】·…—–-]/g, "")
    .replace(/[,.;:!?()'"_/\\]/g, "");
}

// 英文词数：连续字母序列，可含内部撇号；数字、标点、中文不计入。
export function countEnglishWords(text) {
  const matches = text.match(/[A-Za-z]+(?:['’][A-Za-z]+)*/g);
  return matches ? matches.length : 0;
}

function parseSources(raw) {
  const records = new Map();
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("|")) continue;
    const cells = trimmed
      .split("|")
      .slice(1, -1)
      .map((x) => x.trim());
    if (cells[0].includes("---")) continue;
    if (cells[0] === "id" || cells[1] === "kind") continue;
    if (cells.length === 0) continue;
    if (cells.length !== 10) {
      throw new Error(`sources.md 台账列数应为 10，实际 ${cells.length}：${trimmed}`);
    }
    const [id, kind, title, creator, date, container, locator, srcUrl, status, note] = cells;
    if (!KINDS.has(kind)) throw new Error(`sources.md 来源类型非法：${kind}（${id}）`);
    if (!STATUSES.has(status)) throw new Error(`sources.md 核验状态非法：${status}（${id}）`);
    records.set(id, { id, kind, title, creator, date, container, locator, url: srcUrl, status, note });
  }
  return records;
}

function validateCell(cell, label) {
  if (!cell) throw new Error(`${label} 不得为空`);
  if (/[\t\n]/.test(cell)) throw new Error(`${label} 不得包含 Tab 或换行`);
}

function checkContinuing(refs, prefix, label) {
  refs.forEach((ref, i) => {
    const expected = `${prefix}${i + 1}`;
    if (ref !== expected) {
      throw new Error(`${label}编号应从 ${prefix}1 连续递增，第 ${i + 1} 条为 ${ref}，应为 ${expected}`);
    }
  });
}

function parseCitations(notesRaw, textRaw, sources) {
  const citations = [];
  const warnings = [];
  const warned = new Set();
  const combined = `${notesRaw}\n${textRaw}`;
  for (const m of combined.matchAll(CITATION_RE)) {
    const id = `S${m[1]}`;
    const locator = m[2].trim();
    if (!locator) throw new Error(`依据标记 [${id}@] 定位为空`);
    const record = sources.get(id);
    if (!record) throw new Error(`依据标记 [${id}@${locator}] 在 sources.md 中不存在`);
    if (record.status === "not_found") {
      throw new Error(`来源 ${id} 状态为 not_found，不得在正文充当依据`);
    }
    if (record.status === "unverified" && !warned.has(id)) {
      warned.add(id);
      warnings.push(`来源 ${id}（${record.title || "未题名"}）为 unverified，正式引用前需核对原文`);
    }
    citations.push({ id, locator, record });
  }
  return { citations, warnings };
}

export function compileTask(dir) {
  const notesPath = join(dir, "notes.md");
  const textPath = join(dir, "text.md");

  let notesRaw;
  try {
    notesRaw = readFileSync(notesPath, "utf8");
  } catch {
    throw new Error("缺少 notes.md：请按 references/format.md 起草法律英语学习草稿");
  }
  let textRaw = "";
  try {
    textRaw = readFileSync(textPath, "utf8");
  } catch {
    textRaw = "";
  }

  const sources = parseSources(readFileSync(join(dir, "sources.md"), "utf8"));

  const mode = capture(notesRaw, "mode");
  if (!MODES.has(mode)) {
    throw new Error(`任务模式非法：${mode || "（缺失）"}；应为 analyze / translate-en-zh / translate-zh-en / writing / review 之一`);
  }
  const source = capture(notesRaw, "source");
  if (!source) throw new Error("notes.md 字段 \\source{} 缺失或为空");

  // analyze：句子与术语。
  const sentences = [...notesRaw.matchAll(
    /\\sentence\{(EN\d+)\}\{([^{}]*)\}\{([^{}]*)\}\{([^{}]*)\}\{([^{}]*)\}\{([^{}]*)\}/g,
  )].map((m) => ({
    ref: m[1],
    original: m[2].trim(),
    main: m[3].trim(),
    structure: m[4].trim(),
    terms: m[5].trim(),
    translation: m[6].trim(),
  }));
  for (const s of sentences) {
    validateCell(s.original, `\\sentence{${s.ref}} 原句`);
    validateCell(s.main, `\\sentence{${s.ref}} 主干分析`);
    validateCell(s.structure, `\\sentence{${s.ref}} 结构拆解`);
    validateCell(s.terms, `\\sentence{${s.ref}} 术语注释`);
    validateCell(s.translation, `\\sentence{${s.ref}} 参考译文`);
  }

  // 术语（所有模式共用）。
  const terms = [...notesRaw.matchAll(
    /\\term\{(T\d+)\}\{([^{}]*)\}\{([^{}]*)\}\{([^{}]*)\}\{([^{}]*)\}/g,
  )].map((m) => ({
    ref: m[1],
    english: m[2].trim(),
    translation: m[3].trim(),
    meaning: m[4].trim(),
    confusion: m[5].trim(),
  }));
  for (const t of terms) {
    validateCell(t.english, `\\term{${t.ref}} 英文术语`);
    validateCell(t.translation, `\\term{${t.ref}} 中文译名`);
    validateCell(t.meaning, `\\term{${t.ref}} 释义`);
    validateCell(t.confusion, `\\term{${t.ref}} 易混或误译`);
  }

  // 译名一致性：同一归一化英文术语不得有两种以上中文译名。
  const byEnglish = new Map();
  for (const t of terms) {
    const key = normalize(t.english);
    if (!byEnglish.has(key)) {
      byEnglish.set(key, { originals: new Set(), translations: new Set() });
    }
    byEnglish.get(key).originals.add(t.english);
    byEnglish.get(key).translations.add(normalize(t.translation));
  }
  for (const [, group] of byEnglish) {
    if (group.translations.size > 1) {
      throw new Error(
        `术语 ${[...group.originals].join(" / ")} 存在两种以上中文译名：${[...group.translations].join("；")}；同一英文术语在全文须使用同一译名`,
      );
    }
  }

  // 翻译模式：双语对照片段。
  const segs = [...notesRaw.matchAll(
    /\\seg\{(P\d+)\}\{([^{}]*)\}\{([^{}]*)\}\{([^{}]*)\}/g,
  )].map((m) => ({
    ref: m[1],
    sourceFragment: m[2].trim(),
    translation: m[3].trim(),
    note: m[4].trim(),
  }));
  const normalizedText = normalize(textRaw);
  for (const seg of segs) {
    validateCell(seg.sourceFragment, `\\seg{${seg.ref}} 原文片段`);
    validateCell(seg.translation, `\\seg{${seg.ref}} 译文`);
    validateCell(seg.note, `\\seg{${seg.ref}} 翻译说明`);
    if (!normalizedText.includes(normalize(seg.sourceFragment))) {
      throw new Error(`${seg.ref} 的原文片段在 text.md 中未找到`);
    }
    if (normalize(seg.translation) === normalize(seg.sourceFragment)) {
      throw new Error(`${seg.ref} 的译文不得整段与原文相同`);
    }
  }

  // writing：文体、章节、自审意见。
  const docType = capture(notesRaw, "doc");
  const sections = [...notesRaw.matchAll(
    /\\section\{(W\d+)\}\{([^{}]*)\}\{([^{}]*)\}/g,
  )].map((m) => ({
    ref: m[1],
    title: m[2].trim(),
    body: m[3].trim(),
  }));
  for (const sec of sections) {
    validateCell(sec.title, `\\section{${sec.ref}} 标题`);
    validateCell(sec.body, `\\section{${sec.ref}} 正文`);
  }
  const writingErrs = [...notesRaw.matchAll(
    /\\err\{(E\d+)\}\{([^{}]*)\}\{([^{}]*)\}/g,
  )].map((m) => ({
    ref: m[1],
    category: m[2].trim(),
    problem: m[3].trim(),
  }));
  for (const e of writingErrs) {
    validateCell(e.category, `\\err{${e.ref}} 类别`);
    validateCell(e.problem, `\\err{${e.ref}} 问题说明`);
    if (!ERR_CATS.has(e.category)) {
      throw new Error(`\\err{${e.ref}} 类别非法：${e.category}；应为 语法 / 搭配 / 术语 / 语气 / 结构 之一`);
    }
  }

  // review：待改作文、批改对照、修改稿。
  const reviewText = capture(notesRaw, "text");
  const reviewErrs = [...notesRaw.matchAll(
    /\\err\{(E\d+)\}\{([^{}]*)\}\{([^{}]*)\}\{([^{}]*)\}\{([^{}]*)\}/g,
  )].map((m) => ({
    ref: m[1],
    category: m[2].trim(),
    original: m[3].trim(),
    revision: m[4].trim(),
    reason: m[5].trim(),
  }));
  for (const e of reviewErrs) {
    validateCell(e.category, `\\err{${e.ref}} 类别`);
    validateCell(e.original, `\\err{${e.ref}} 原句`);
    validateCell(e.revision, `\\err{${e.ref}} 修改`);
    validateCell(e.reason, `\\err{${e.ref}} 理由`);
    if (!ERR_CATS.has(e.category)) {
      throw new Error(`\\err{${e.ref}} 类别非法：${e.category}；应为 语法 / 搭配 / 术语 / 语气 / 结构 之一`);
    }
  }
  const revised = capture(notesRaw, "revised");

  // 卡片（所有模式共用）。
  const cards = [...notesRaw.matchAll(/\\card\{([^{}]*)\}\{([^{}]*)\}/g)].map(
    (m) => ({ front: m[1].trim(), back: m[2].trim() }),
  );
  for (const card of cards) {
    validateCell(card.front, "卡片正面");
    validateCell(card.back, "卡片背面");
  }

  // 分模式硬门槛。
  if (mode === "analyze") {
    checkContinuing(sentences.map((s) => s.ref), "EN", "句子");
    checkContinuing(terms.map((t) => t.ref), "T", "术语");
    if (sentences.length < 3) throw new Error(`analyze 模式句子 \\sentence 至少 3 条，实际 ${sentences.length}`);
    if (terms.length < 5) throw new Error(`analyze 模式术语 \\term 至少 5 条，实际 ${terms.length}`);
  } else if (mode === "translate-en-zh" || mode === "translate-zh-en") {
    checkContinuing(segs.map((s) => s.ref), "P", "片段");
    checkContinuing(terms.map((t) => t.ref), "T", "术语");
    if (segs.length < 3) throw new Error(`翻译模式片段 \\seg 至少 3 条，实际 ${segs.length}`);
    if (terms.length < 3) throw new Error(`翻译模式术语 \\term 至少 3 条，实际 ${terms.length}`);
  } else if (mode === "writing") {
    if (!DOC_TYPES.has(docType)) {
      throw new Error(`\\doc{} 文体非法：${docType || "（缺失）"}；应为 memo / essay / letter 之一`);
    }
    checkContinuing(sections.map((s) => s.ref), "W", "章节");
    if (sections.length < 3) throw new Error(`writing 模式章节 \\section 至少 3 条，实际 ${sections.length}`);
    const words = sections.reduce((sum, s) => sum + countEnglishWords(s.body), 0);
    if (words < 150) throw new Error(`writing 模式正文英文总词数至少 150，实际 ${words}`);
    if (writingErrs.length < 1) throw new Error("writing 模式自审 \\err 至少 1 条");
  } else if (mode === "review") {
    if (!reviewText) throw new Error("review 模式 \\text{} 待改作文缺失或为空");
    checkContinuing(reviewErrs.map((e) => e.ref), "E", "批改");
    if (reviewErrs.length < 2) throw new Error(`review 模式批改 \\err 至少 2 条，实际 ${reviewErrs.length}`);
    if (!revised) throw new Error("review 模式 \\revised{} 完整修改稿缺失或为空");
    const words = countEnglishWords(revised);
    if (words < 80) throw new Error(`review 模式修改稿英文词数至少 80，实际 ${words}`);
  }

  if (cards.length < 4) throw new Error(`自测卡片 \\card 至少 4 张，实际 ${cards.length}`);

  const { citations, warnings } = parseCitations(notesRaw, textRaw, sources);
  const sourceList = [...sources.values()];

  const writingWords = sections.reduce((sum, s) => sum + countEnglishWords(s.body), 0);
  const revisedWords = countEnglishWords(revised);

  return {
    mode,
    source,
    docType,
    sentences,
    terms,
    segs,
    sections,
    writingErrs,
    reviewText,
    reviewErrs,
    revised,
    cards,
    citations,
    sourceList,
    warnings,
    counts: {
      sentences: sentences.length,
      terms: terms.length,
      segs: segs.length,
      sections: sections.length,
      writingWords,
      reviewErrs: reviewErrs.length,
      revisedWords,
      cards: cards.length,
    },
  };
}

const MODE_LABEL = {
  "analyze": "精读分析",
  "translate-en-zh": "英译中对照译文",
  "translate-zh-en": "中译英对照译文",
  "writing": "英文写作成品",
  "review": "批改对照与修改稿",
};

// 渲染交付 Markdown。
export function renderMarkdown(result) {
  const lines = [];
  const label = MODE_LABEL[result.mode] || result.mode;
  lines.push(`# 法律英语笔记 — ${label}`);
  lines.push("");
  lines.push(`- 任务模式：${result.mode}`);
  lines.push(`- 文本出处：${result.source}`);
  lines.push("");

  if (result.mode === "analyze") {
    lines.push("## 一、长难句精读");
    lines.push("");
    for (const s of result.sentences) {
      lines.push(`### ${s.ref} 原句`);
      lines.push("");
      lines.push(`> ${s.original}`);
      lines.push("");
      lines.push(`- 主干分析：${s.main}`);
      lines.push(`- 结构与语法拆解：${s.structure}`);
      lines.push(`- 术语注释：${s.terms}`);
      lines.push(`- 参考译文：${s.translation}`);
      lines.push("");
    }
  } else if (result.mode === "translate-en-zh" || result.mode === "translate-zh-en") {
    lines.push("## 一、双语对照译文");
    lines.push("");
    for (const seg of result.segs) {
      lines.push(`### ${seg.ref}`);
      lines.push("");
      lines.push(`- 原文：${seg.sourceFragment}`);
      lines.push(`- 译文：${seg.translation}`);
      lines.push(`- 翻译说明：${seg.note}`);
      lines.push("");
    }
  } else if (result.mode === "writing") {
    lines.push(`## 一、英文写作成品（${result.docType}）`);
    lines.push("");
    for (const sec of result.sections) {
      lines.push(`### ${sec.ref} ${sec.title}`);
      lines.push("");
      lines.push(sec.body);
      lines.push("");
    }
    lines.push("## 二、自审意见");
    lines.push("");
    lines.push("| 编号 | 类别 | 问题说明 |");
    lines.push("|---|---|---|");
    for (const e of result.writingErrs) {
      lines.push(`| ${e.ref} | ${e.category} | ${e.problem} |`);
    }
    lines.push("");
  } else if (result.mode === "review") {
    lines.push("## 一、待改作文");
    lines.push("");
    lines.push(result.reviewText);
    lines.push("");
    lines.push("## 二、批改对照");
    lines.push("");
    lines.push("| 编号 | 类别 | 原句 | 修改 | 理由 |");
    lines.push("|---|---|---|---|---|");
    for (const e of result.reviewErrs) {
      lines.push(`| ${e.ref} | ${e.category} | ${e.original} | ${e.revision} | ${e.reason} |`);
    }
    lines.push("");
    lines.push("## 三、修改稿");
    lines.push("");
    lines.push(result.revised);
    lines.push("");
  }

  if (result.terms.length > 0) {
    lines.push("## 术语表 Glossary");
    lines.push("");
    lines.push("| 英文术语 | 中文译名 | 释义 | 易混或误译 |");
    lines.push("|---|---|---|---|");
    for (const t of result.terms) {
      lines.push(`| ${t.english} | ${t.translation} | ${t.meaning} | ${t.confusion} |`);
    }
    lines.push("");
  }

  lines.push("## 自测卡片");
  lines.push("");
  for (const card of result.cards) {
    lines.push(`- 问：${card.front}`);
    lines.push(`  答：${card.back}`);
  }
  lines.push("");

  lines.push("## 核验状态");
  lines.push("");
  if (result.warnings.length === 0) {
    lines.push("引用来源均已核验（verified）。");
  } else {
    for (const w of result.warnings) lines.push(`- ${w}`);
  }
  lines.push("");

  lines.push("## 参考来源 References");
  lines.push("");
  for (const rec of result.sourceList) {
    const loc = rec.locator ? `（${rec.locator}）` : "";
    lines.push(
      `- [${rec.id}] ${rec.title}${loc}｜${rec.creator || ""}｜${rec.date || ""}｜${rec.container || ""}｜状态：${rec.status}${rec.note ? `｜备注：${rec.note}` : ""}`,
    );
  }
  lines.push("");
  return lines.join("\n");
}

// 渲染 Anki 兼容卡片 TSV。
export function renderTsv(result) {
  const tags = "lex-legal-english";
  const rows = ["#separator:tab", "#html:false", "#columns:Front\tBack\tTags"];
  for (const t of result.terms) {
    rows.push(`${t.english}\t${t.translation}｜${t.meaning}｜${t.confusion}\t${tags}`);
  }
  for (const card of result.cards) {
    rows.push(`${card.front}\t${card.back}\t${tags}`);
  }
  return rows.join("\n") + "\n";
}
