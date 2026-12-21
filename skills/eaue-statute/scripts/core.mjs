// eaue-statute 核心解析、归一化与校验逻辑。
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

const PUNCT = {
  "，": ",",
  "、": ",",
  "；": ";",
  "：": ":",
  "（": "(",
  "）": ")",
  "。": ".",
  "！": "!",
  "？": "?",
  "“": '"',
  "”": '"',
  "‘": "'",
  "’": "'",
  "《": "<",
  "》": ">",
};

// 归一化：NFKC、去空白、全角标点转半角规范标点。
export function normalizeText(input) {
  return String(input)
    .normalize("NFKC")
    .replace(/[\s　]+/g, "")
    .replace(/[，、；：（）。！？“”‘’《》]/g, (ch) => PUNCT[ch] ?? ch);
}

// 返回首个差异位置；一致返回 null。
export function diffPosition(aRaw, bRaw) {
  const a = normalizeText(aRaw);
  const b = normalizeText(bRaw);
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i += 1) {
    if (a[i] !== b[i]) {
      const start = Math.max(0, i - 6);
      return {
        index: i,
        aContext: a.slice(start, i + 7),
        bContext: b.slice(start, i + 7),
      };
    }
  }
  return null;
}

function capture(text, name) {
  const re = new RegExp(`\\\\${name}\\{([^{}]*)\\}`);
  const m = text.match(re);
  return m ? m[1].trim() : "";
}

function captureAll(text, re) {
  const out = [];
  for (const m of text.matchAll(re)) out.push(m.slice(1));
  return out;
}

function parseStatuteFile(raw) {
  const lines = raw.split(/\r?\n/);
  let law = "";
  let version = "";
  let url = "";
  let bodyLines = lines;
  if (lines[0] && lines[0].includes("|")) {
    const meta = lines[0].split("|").map((x) => x.trim());
    law = meta[0] ?? "";
    version = meta[1] ?? "";
    url = meta[2] ?? "";
    bodyLines = lines.slice(1);
  }
  const body = bodyLines.join("\n").trim();
  const m = body.match(/^\s*(第[0-9一二三四五六七八九十百零]+条)/);
  const article = m ? m[1] : "";
  return { law, version, url, article, body };
}

function parseSources(raw) {
  const records = new Map();
  const lines = raw.split(/\r?\n/);
  for (const line of lines) {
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

const CITATION_RE = /\[S(\d+)@([^\]]*)\]/g;

export function compileTask(dir) {
  const statutePath = join(dir, "statute.txt");
  const notesPath = join(dir, "notes.md");
  const sourcesPath = join(dir, "sources.md");

  let statuteRaw;
  try {
    statuteRaw = readFileSync(statutePath, "utf8");
  } catch {
    throw new Error("缺少 statute.txt：请先把条文原文逐字抄录到任务目录");
  }
  let notesRaw;
  try {
    notesRaw = readFileSync(notesPath, "utf8");
  } catch {
    throw new Error("缺少 notes.md：请按 references/format.md 起草精读草稿");
  }
  let sourcesRaw = "";
  try {
    sourcesRaw = readFileSync(sourcesPath, "utf8");
  } catch {
    sourcesRaw = "";
  }

  const statute = parseStatuteFile(statuteRaw);
  const sources = parseSources(sourcesRaw);

  const required = [
    "law",
    "version",
    "article",
    "text",
    "location",
    "history",
    "effect",
    "burden",
    "related",
    "interpretation",
    "debate",
    "trap",
    "apply",
  ];
  const fields = {};
  for (const name of required) {
    const value = capture(notesRaw, name);
    if (!value) throw new Error(`notes.md 字段 \\${name}{} 缺失或为空`);
    fields[name] = value;
  }

  const elements = captureAll(
    notesRaw,
    /\\element\{([^{}]*)\}\{([^{}]*)\}\{([^{}]*)\}/g,
  ).map(([name, meaning, criteria]) => ({
    name: name.trim(),
    meaning: meaning.trim(),
    criteria: criteria.trim(),
  }));
  for (const el of elements) {
    if (!el.name || !el.meaning || !el.criteria) {
      throw new Error("\\element 三个参数（要件名、含义、认定要点）均不得为空");
    }
  }
  if (elements.length < 2) throw new Error(`构成要件 \\element 至少 2 个，实际 ${elements.length}`);

  const cards = captureAll(notesRaw, /\\card\{([^{}]*)\}\{([^{}]*)\}/g).map(
    ([front, back]) => ({ front: front.trim(), back: back.trim() }),
  );
  for (const card of cards) {
    if (!card.front || !card.back) throw new Error("\\card 问答两栏均不得为空");
    if (/[\t\n]/.test(card.front) || /[\t\n]/.test(card.back)) {
      throw new Error("卡片内容不得包含 Tab 或换行");
    }
  }
  if (cards.length < 4) throw new Error(`学习卡片 \\card 至少 4 张，实际 ${cards.length}`);

  // 条文逐字一致校验（归一化后）。
  const diff = diffPosition(fields.text, statute.body);
  if (diff) {
    throw new Error(
      `\\text{} 与 statute.txt 条文原文不一致：首个差异在第 ${diff.index + 1} 个字符；` +
        `草稿：「${diff.aContext}」；原文：「${diff.bContext}」`,
    );
  }
  if (fields.article !== statute.article) {
    throw new Error(
      `\\article{}（${fields.article}）与 statute.txt 条号（${statute.article}）不一致`,
    );
  }

  // 依据标记校验。
  const citations = [];
  const warnings = [];
  for (const m of notesRaw.matchAll(CITATION_RE)) {
    const id = `S${m[1]}`;
    const locator = m[2].trim();
    const record = sources.get(id);
    if (!record) throw new Error(`依据标记 [${id}@${locator}] 在 sources.md 中不存在`);
    if (record.status === "not_found") {
      throw new Error(`来源 ${id} 状态为 not_found，不得在正文充当依据`);
    }
    citations.push({ id, locator, record });
    if (record.status === "unverified") {
      warnings.push(`来源 ${id}（${record.title || "未题名"}）为 unverified，正式引用前需核对原文`);
    }
  }

  const sourceList = [...sources.values()];

  return {
    law: fields.law,
    version: fields.version,
    article: fields.article,
    sourceUrl: statute.url,
    text: fields.text,
    location: fields.location,
    history: fields.history,
    effect: fields.effect,
    burden: fields.burden,
    related: fields.related,
    interpretation: fields.interpretation,
    debate: fields.debate,
    trap: fields.trap,
    apply: fields.apply,
    elements,
    cards,
    citations,
    sourceList,
    warnings,
  };
}

// 渲染精读笔记 Markdown。
export function renderMarkdown(result) {
  const lines = [];
  lines.push(`# 法条精读：《${result.law}》${result.article}`);
  lines.push("");
  lines.push(`> 版本：${result.version}${result.sourceUrl ? `｜来源：${result.sourceUrl}` : ""}`);
  lines.push("");
  lines.push("## 一、条文原文");
  lines.push("");
  lines.push(result.text);
  lines.push("");
  lines.push("## 二、体系位置");
  lines.push("");
  lines.push(result.location);
  lines.push("");
  lines.push("## 三、沿革");
  lines.push("");
  lines.push(result.history);
  lines.push("");
  lines.push("## 四、构成要件");
  lines.push("");
  for (const el of result.elements) {
    lines.push(`### ${el.name}`);
    lines.push("");
    lines.push(`- 含义：${el.meaning}`);
    lines.push(`- 认定要点：${el.criteria}`);
    lines.push("");
  }
  lines.push("## 五、法律效果");
  lines.push("");
  lines.push(result.effect);
  lines.push("");
  lines.push("## 六、举证责任与程序要点");
  lines.push("");
  lines.push(result.burden);
  lines.push("");
  lines.push("## 七、关联条文");
  lines.push("");
  lines.push(result.related);
  lines.push("");
  lines.push("## 八、司法解释与指导案例");
  lines.push("");
  lines.push(result.interpretation);
  lines.push("");
  lines.push("## 九、学说与实务争议");
  lines.push("");
  lines.push(result.debate);
  lines.push("");
  lines.push("## 十、易错点");
  lines.push("");
  lines.push(result.trap);
  lines.push("");
  lines.push("## 十一、案例演练");
  lines.push("");
  lines.push(result.apply);
  lines.push("");
  lines.push("## 十二、学习卡片");
  lines.push("");
  result.cards.forEach((card, i) => {
    lines.push(`${i + 1}. 问：${card.front}`);
    lines.push(`   答：${card.back}`);
  });
  lines.push("");
  lines.push("## 核验状态");
  lines.push("");
  if (result.warnings.length === 0) {
    lines.push("引用来源均已核验（verified）。");
  } else {
    for (const w of result.warnings) lines.push(`- ${w}`);
  }
  lines.push("");
  lines.push("## 参考来源");
  lines.push("");
  for (const rec of result.sourceList) {
    const loc = rec.locator ? `（${rec.locator}）` : "";
    lines.push(`- [${rec.id}] ${rec.title}${loc}｜${rec.creator || ""}｜${rec.date || ""}｜${rec.container || ""}｜状态：${rec.status}${rec.note ? `｜备注：${rec.note}` : ""}`);
  }
  lines.push("");
  return lines.join("\n");
}

// 渲染 Anki 兼容 TSV。
export function renderTsv(result) {
  const tags = `eaue-statute ${result.law}`;
  const rows = ["#separator:tab", "#html:false", "#columns:Front\tBack\tTags"];
  for (const card of result.cards) {
    rows.push(`${card.front}\t${card.back}\t${tags}`);
  }
  return rows.join("\n") + "\n";
}
