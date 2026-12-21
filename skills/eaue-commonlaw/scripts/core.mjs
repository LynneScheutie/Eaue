// eaue-commonlaw 核心解析、校验与渲染逻辑。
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

const CITATION_RE = /\[S(\d+)@([^\]]*)\]/g;

// 引证基本要素：含四位年份与字母出处（汇编缩写或法院名）。
const CITATION_YEAR_RE = /\b(18|19|20)\d{2}\b|\[\d{4}\]|\(\d{4}\)/;
const CITATION_LETTER_RE = /[A-Za-z]/;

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

function validateCell(cell, label) {
  if (!cell) throw new Error(`${label} 不得为空`);
  if (/[\t\n]/.test(cell)) throw new Error(`${label} 不得包含 Tab 或换行`);
}

export function checkCitationFormat(citation) {
  if (!citation) throw new Error("引证 \\citation{} 缺失或为空");
  if (!CITATION_YEAR_RE.test(citation)) {
    throw new Error(
      `引证「${citation}」缺少年份要素；示例格式：[1932] AC 562、(1854) 9 Exch 341、248 N.Y. 339 (1928)`,
    );
  }
  if (!CITATION_LETTER_RE.test(citation)) {
    throw new Error(`引证「${citation}」缺少出处汇编或法院名称要素`);
  }
  return true;
}

export function compileTask(dir) {
  const notesPath = join(dir, "notes.md");
  const sourcesPath = join(dir, "sources.md");

  let notesRaw;
  try {
    notesRaw = readFileSync(notesPath, "utf8");
  } catch {
    throw new Error("缺少 notes.md：请按 references/format.md 起草判例摘要草稿");
  }
  let sourcesRaw = "";
  try {
    sourcesRaw = readFileSync(sourcesPath, "utf8");
  } catch {
    sourcesRaw = "";
  }

  const sources = parseSources(sourcesRaw);

  // 必填字段：元信息与 IRAC 四层。
  const required = [
    "case",
    "citation",
    "court",
    "year",
    "facts",
    "issue",
    "rule",
    "holding",
    "reasoning",
  ];
  const fields = {};
  for (const name of required) {
    const value = capture(notesRaw, name);
    if (!value) throw new Error(`notes.md 字段 \\${name}{} 缺失或为空`);
    fields[name] = value;
  }

  if (!/^\d{4}$/.test(fields.year)) {
    throw new Error(`年份 \\year{} 应为四位数字，实际：${fields.year}`);
  }
  checkCitationFormat(fields.citation);

  // 选填字段。
  const optional = ["procedural", "dicta", "dissent", "comment"];
  for (const name of optional) {
    fields[name] = capture(notesRaw, name);
  }

  // 推理步骤：编号从 R1 起连续。
  const stepMatches = [...notesRaw.matchAll(/\\step\{(R\d+)\}\{([^{}]*)\}((?:\[S\d+@[^\]]*\])*)/g)];
  const steps = stepMatches.map((m) => ({
    ref: m[1],
    text: m[2].trim(),
    marks: [...m[3].matchAll(CITATION_RE)].map((x) => ({ id: `S${x[1]}`, locator: x[2].trim() })),
  }));
  if (steps.length < 1) throw new Error("推理至少需要一条 \\step 步骤");
  steps.forEach((step, i) => {
    const expected = `R${i + 1}`;
    if (step.ref !== expected) {
      throw new Error(`推理步骤编号应从 R1 连续递增，第 ${i + 1} 条为 ${step.ref}，应为 ${expected}`);
    }
    if (!step.text) throw new Error(`\\step{${step.ref}} 推理内容不得为空`);
  });

  // 术语：至少 5 条，三参数齐全且单元格干净。
  const vocab = captureAll(
    notesRaw,
    /\\vocab\{([^{}]*)\}\{([^{}]*)\}\{([^{}]*)\}/g,
  ).map(([term, meaning, example]) => ({
    term: term.trim(),
    meaning: meaning.trim(),
    example: example.trim(),
  }));
  for (const v of vocab) {
    validateCell(v.term, "术语英文");
    validateCell(v.meaning, "术语释义");
    validateCell(v.example, "术语例句");
  }
  if (vocab.length < 5) throw new Error(`法律英语术语 \\vocab 至少 5 条，实际 ${vocab.length}`);

  // 补充问答卡片（可选）。
  const cards = captureAll(notesRaw, /\\card\{([^{}]*)\}\{([^{}]*)\}/g).map(
    ([front, back]) => ({ front: front.trim(), back: back.trim() }),
  );
  for (const card of cards) {
    validateCell(card.front, "卡片正面");
    validateCell(card.back, "卡片背面");
  }

  // 依据标记校验（覆盖正文与步骤内全部标记）。
  const citations = [];
  const warnings = [];
  const warned = new Set();
  for (const m of notesRaw.matchAll(CITATION_RE)) {
    const id = `S${m[1]}`;
    const locator = m[2].trim();
    const record = sources.get(id);
    if (!record) throw new Error(`依据标记 [${id}@${locator}] 在 sources.md 中不存在`);
    if (record.status === "not_found") {
      throw new Error(`来源 ${id} 状态为 not_found，不得在正文充当依据`);
    }
    citations.push({ id, locator, record });
    if (record.status === "unverified" && !warned.has(id)) {
      warned.add(id);
      warnings.push(`来源 ${id}（${record.title || "未题名"}）为 unverified，正式引用前需核对原文`);
    }
  }

  const sourceList = [...sources.values()];

  return {
    case: fields.case,
    citation: fields.citation,
    court: fields.court,
    year: fields.year,
    procedural: fields.procedural,
    facts: fields.facts,
    issue: fields.issue,
    rule: fields.rule,
    holding: fields.holding,
    reasoning: fields.reasoning,
    steps,
    dicta: fields.dicta,
    dissent: fields.dissent,
    comment: fields.comment,
    vocab,
    cards,
    citations,
    sourceList,
    warnings,
  };
}

// 渲染中英对照 case brief Markdown。
export function renderMarkdown(result) {
  const lines = [];
  lines.push(`# Case Brief — ${result.case}`);
  lines.push("");
  lines.push("## 基本信息 Basic Information");
  lines.push("");
  lines.push(`- 案件名称：${result.case}`);
  lines.push(`- 引证：${result.citation}`);
  lines.push(`- 法院：${result.court}`);
  lines.push(`- 年份：${result.year}`);
  if (result.procedural) lines.push(`- 程序经过：${result.procedural}`);
  lines.push("");

  lines.push("## 一、案情 Facts");
  lines.push("");
  lines.push(result.facts);
  lines.push("");

  lines.push("## 二、争点 Issue");
  lines.push("");
  lines.push(result.issue);
  lines.push("");

  lines.push("## 三、规则 Rule");
  lines.push("");
  lines.push(result.rule);
  lines.push("");

  lines.push("## 四、裁判结论 Holding");
  lines.push("");
  lines.push(result.holding);
  lines.push("");

  lines.push("## 五、推理 Reasoning");
  lines.push("");
  lines.push(result.reasoning);
  lines.push("");
  for (const step of result.steps) {
    const marks = step.marks.map((x) => `[${x.id}@${x.locator}]`).join("");
    lines.push(`- ${step.ref}：${step.text}${marks}`);
  }
  lines.push("");

  lines.push("## 六、附随意见 Dicta");
  lines.push("");
  lines.push(result.dicta || "本案未在草稿中记录附随意见。");
  lines.push("");

  lines.push("## 七、异议 Dissent");
  lines.push("");
  lines.push(result.dissent || "本案未在草稿中记录异议意见。");
  lines.push("");

  lines.push("## 八、比较法观察 Comparative Note");
  lines.push("");
  lines.push(result.comment || "草稿未填写比较法观察。");
  lines.push("");

  lines.push("## 九、术语表 Glossary");
  lines.push("");
  lines.push("| Term | 中文释义 | 例句 |");
  lines.push("|---|---|---|");
  for (const v of result.vocab) {
    lines.push(`| ${v.term} | ${v.meaning} | ${v.example} |`);
  }
  lines.push("");

  lines.push("## 核验状态 Verification");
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

// 渲染 Anki 兼容术语卡 TSV。
export function renderTsv(result) {
  const tags = `eaue-commonlaw ${result.case}`;
  const rows = ["#separator:tab", "#html:false", "#columns:Front\tBack\tTags"];
  for (const v of result.vocab) {
    rows.push(`${v.term}\t${v.meaning}｜${v.example}\t${tags}`);
  }
  for (const card of result.cards) {
    rows.push(`${card.front}\t${card.back}\t${tags}`);
  }
  return rows.join("\n") + "\n";
}
