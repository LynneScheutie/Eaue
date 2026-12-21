// eaue-read 判例与论文精读：解析、硬门槛校验与渲染。
// 只用 node: 内置模块；不联网；不依赖当前工作目录；输出内容不含本机绝对路径；
// 不读取系统当前时间生成内容，日期一律来自任务文件。

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const VALID_KINDS = new Set([
  "statute",
  "judicial_interpretation",
  "case",
  "book",
  "journal",
  "web",
  "report",
  "other",
]);

const VALID_STATUS = new Set(["verified", "unverified", "not_found"]);

const VALID_MODES = new Set(["article", "judgment"]);

const SOURCE_COLUMNS = [
  "id",
  "kind",
  "title",
  "creator",
  "date",
  "container",
  "locator",
  "url",
  "status",
  "note",
];

export class ValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = "ValidationError";
  }
}

// ---------- 纯文本标记解析 ----------

// 从 text 的位置 i 起读取一个平衡花括号组，返回 { value, next }。
function readBraced(text, i) {
  if (text[i] !== "{") {
    throw new ValidationError(`标记语法错误：位置 ${i + 1} 应为 {`);
  }
  let depth = 0;
  let start = i + 1;
  for (let j = i; j < text.length; j += 1) {
    if (text[j] === "{") depth += 1;
    else if (text[j] === "}") {
      depth -= 1;
      if (depth === 0) {
        return { value: text.slice(start, j), next: j + 1 };
      }
    }
  }
  throw new ValidationError("标记语法错误：存在未闭合的花括号");
}

// 解析命令后的全部参数组。
function parseArgs(text, i) {
  const args = [];
  let cursor = i;
  while (cursor < text.length && text[cursor] === "{") {
    const braced = readBraced(text, cursor);
    args.push(braced.value.trim());
    cursor = braced.next;
  }
  return { args, next: cursor };
}

const COMMAND_RE = /\\([A-Za-z]+)(?=\{)/g;

export function parseNotes(text) {
  const note = {
    title: "",
    mode: "",
    meta: { creator: "", source: "", year: "" },
    question: "",
    thesis: "",
    map: { label: "", steps: [] },
    concepts: [],
    method: "",
    evidence: "",
    critique: { label: "", points: [] },
    transfers: [],
    cards: [],
  };

  let section = "";
  let match;
  COMMAND_RE.lastIndex = 0;
  while ((match = COMMAND_RE.exec(text)) !== null) {
    const name = match[1];
    const { args, next } = parseArgs(text, match.index + name.length + 1);
    COMMAND_RE.lastIndex = next;

    switch (name) {
      case "title":
        note.title = args[0] ?? "";
        break;
      case "mode":
        note.mode = args[0] ?? "";
        break;
      case "meta":
        note.meta.creator = args[0] ?? "";
        note.meta.source = args[1] ?? "";
        note.meta.year = args[2] ?? "";
        break;
      case "question":
        note.question = args[0] ?? "";
        break;
      case "thesis":
        note.thesis = args[0] ?? "";
        break;
      case "map":
        section = "map";
        note.map.label = args[0] ?? "";
        break;
      case "step": {
        if (section !== "map") {
          throw new ValidationError(`\\step 必须位于 \\map 之下（编号 ${args[0]}）`);
        }
        const tailEnd = text.indexOf("\n", next);
        const tail = text.slice(next, tailEnd === -1 ? text.length : tailEnd);
        const refs = [...extractRefs(args.join(" ")), ...extractRefs(tail)];
        note.map.steps.push({
          id: args[0] ?? "",
          reason: args[1] ?? "",
          basis: args[2] ?? "",
          refs,
        });
        break;
      }
      case "concept":
        note.concepts.push({ term: args[0] ?? "", explanation: args[1] ?? "" });
        break;
      case "method":
        note.method = args[0] ?? "";
        break;
      case "evidence":
        note.evidence = args[0] ?? "";
        break;
      case "critique":
        section = "critique";
        note.critique.label = args[0] ?? "";
        break;
      case "point": {
        if (section !== "critique") {
          throw new ValidationError(`\\point 必须位于 \\critique 之下（评价 ${args[0]}）`);
        }
        const tailEnd = text.indexOf("\n", next);
        const tail = text.slice(next, tailEnd === -1 ? text.length : tailEnd);
        const refs = [...extractRefs(args.join(" ")), ...extractRefs(tail)];
        note.critique.points.push({
          evaluation: args[0] ?? "",
          reason: args[1] ?? "",
          rebuttal: args[2] ?? "",
          refs,
        });
        break;
      }
      case "transfer":
        note.transfers.push(args[0] ?? "");
        break;
      case "card":
        note.cards.push({ front: args[0] ?? "", back: args[1] ?? "" });
        break;
      default:
        throw new ValidationError(`未知标记 \\${name}`);
    }
  }

  return note;
}

// ---------- 来源台账解析 ----------

export function parseSources(text) {
  const rows = [];
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line.startsWith("|")) continue;
    const cells = line
      .split("|")
      .slice(1, -1)
      .map((cell) => cell.trim());
    if (cells.every((cell) => /^:?-{2,}:?$/.test(cell))) continue; // 分隔行
    if (cells[0] === "id") continue; // 表头
    if (cells.length === 0) continue;
    rows.push(cells);
  }

  const sources = new Map();
  for (const cells of rows) {
    if (cells.length !== SOURCE_COLUMNS.length) {
      throw new ValidationError(
        `sources.md 台账字段数应为 ${SOURCE_COLUMNS.length} 列，实际 ${cells.length} 列：${cells[0] ?? "空行"}`,
      );
    }
    const record = Object.fromEntries(SOURCE_COLUMNS.map((col, idx) => [col, cells[idx]]));
    if (!/^S\d+$/.test(record.id)) {
      throw new ValidationError(`来源编号格式应为 S 加数字：${record.id}`);
    }
    if (!VALID_KINDS.has(record.kind)) {
      throw new ValidationError(`来源 ${record.id} 的 kind 非法：${record.kind}`);
    }
    if (!VALID_STATUS.has(record.status)) {
      throw new ValidationError(`来源 ${record.id} 的 status 非法：${record.status}`);
    }
    if (sources.has(record.id)) {
      throw new ValidationError(`来源编号重复：${record.id}`);
    }
    sources.set(record.id, record);
  }
  return sources;
}

// ---------- 依据标记 ----------

const REF_RE = /\[S(\d+)@([^\]]*)\]/g;

export function extractRefs(text) {
  const refs = [];
  let match;
  REF_RE.lastIndex = 0;
  while ((match = REF_RE.exec(text)) !== null) {
    refs.push({ id: `S${match[1]}`, locator: match[2].trim() });
  }
  return refs;
}

function collectAllRefs(note) {
  const refs = [];
  for (const step of note.map.steps) refs.push(...step.refs);
  for (const point of note.critique.points) refs.push(...point.refs);
  return refs;
}

// ---------- 校验 ----------

function requireNonEmpty(value, label) {
  if (!value) throw new ValidationError(`缺少必需字段：${label}`);
}

function checkSteps(steps) {
  if (steps.length === 0) {
    throw new ValidationError("论证地图 \\map 下至少需要 1 个 \\step");
  }
  const numbers = steps.map((step) => {
    const match = /^P(\d+)$/.exec(step.id);
    if (!match) throw new ValidationError(`步骤编号格式应为 P 加数字：${step.id}`);
    return Number(match[1]);
  });
  const sorted = [...numbers].sort((a, b) => a - b);
  for (let i = 0; i < sorted.length; i += 1) {
    if (sorted[i] !== i + 1) {
      throw new ValidationError(`步骤编号不连续：缺少 P${i + 1}`);
    }
  }
  if (new Set(numbers).size !== numbers.length) {
    throw new ValidationError("步骤编号存在重复");
  }
  for (const step of steps) {
    requireNonEmpty(step.reason, `${step.id} 的前提或理由`);
  }
}

function checkCritique(points) {
  if (points.length < 2) {
    throw new ValidationError(`批判评价 \\critique 至少需要 2 条 \\point，实际 ${points.length} 条`);
  }
  for (const point of points) {
    requireNonEmpty(point.evaluation, "point 的评价");
    if (!point.reason) {
      throw new ValidationError(`批判评价「${point.evaluation}」缺少理由`);
    }
  }
}

function checkCards(cards) {
  if (cards.length < 4) {
    throw new ValidationError(`学习卡片 \\card 至少需要 4 张，实际 ${cards.length} 张`);
  }
  for (const card of cards) {
    requireNonEmpty(card.front, "card 的正面问题");
    requireNonEmpty(card.back, "card 的背面答案");
    if (/\t|\r|\n/.test(card.front) || /\t|\r|\n/.test(card.back)) {
      throw new ValidationError("卡片单元格内不得出现制表符或换行");
    }
  }
}

function checkRefs(refs, sources) {
  const warnings = [];
  const warned = new Set();
  for (const ref of refs) {
    const record = sources.get(ref.id);
    if (!record) {
      throw new ValidationError(`依据标记 ${ref.id}@${ref.locator} 在 sources.md 台账中不存在`);
    }
    if (record.status === "not_found") {
      throw new ValidationError(`来源 ${ref.id} 已标记 not_found，不得在正文中作为依据使用`);
    }
    if (record.status === "unverified" && !warned.has(ref.id)) {
      warned.add(ref.id);
      warnings.push(`来源 ${ref.id}（${record.title}）尚未核验，交付物中已提示，引用时需回查原文。`);
    }
  }
  return warnings;
}

export function validate(note, sources) {
  requireNonEmpty(note.title, "title");
  requireNonEmpty(note.mode, "mode");
  requireNonEmpty(note.question, "question");
  requireNonEmpty(note.thesis, "thesis");
  requireNonEmpty(note.meta.creator, "meta 作者/法院");
  requireNonEmpty(note.meta.source, "meta 出处");
  requireNonEmpty(note.meta.year, "meta 年份");
  if (!VALID_MODES.has(note.mode)) {
    throw new ValidationError(`mode 只能是 article 或 judgment，实际：${note.mode}`);
  }
  checkSteps(note.map.steps);
  if (note.concepts.length < 2) {
    throw new ValidationError(`关键概念 \\concept 至少需要 2 个，实际 ${note.concepts.length} 个`);
  }
  for (const concept of note.concepts) {
    requireNonEmpty(concept.term, "concept 的概念名");
    requireNonEmpty(concept.explanation, "concept 的解释");
  }
  requireNonEmpty(note.method, "method 论证方法");
  requireNonEmpty(note.evidence, "evidence 材料/证据");
  checkCritique(note.critique.points);
  if (note.transfers.length === 0) {
    throw new ValidationError("可迁移知识点 \\transfer 至少需要 1 条");
  }
  checkCards(note.cards);
  const warnings = checkRefs(collectAllRefs(note), sources);
  return warnings;
}

// ---------- 渲染 ----------

function renderRefs(refs) {
  if (refs.length === 0) return "";
  return refs.map((ref) => `[${ref.id}${ref.locator ? `@${ref.locator}` : ""}]`).join(" ");
}

export function renderMarkdown(note, sources, warnings) {
  const modeLabel = note.mode === "judgment" ? "判例" : "论文";
  const lines = [];
  lines.push(`# 精读笔记：${note.title}`);
  lines.push("");
  lines.push("## 元信息");
  lines.push(`- 模式：${modeLabel}`);
  lines.push(`- 作者/法院：${note.meta.creator}`);
  lines.push(`- 出处：${note.meta.source}`);
  lines.push(`- 年份：${note.meta.year}`);
  lines.push("");
  lines.push("## 一、阅读问题与核心论点");
  lines.push(`- **线索问题**：${note.question}`);
  lines.push(`- **核心论点**：${note.thesis}`);
  lines.push("");
  lines.push("## 二、论证地图（康奈尔笔记：左栏线索问题 / 右栏要点）");
  lines.push("");
  lines.push("| 线索问题 | 要点与依据 |");
  lines.push("|---|---|");
  for (const step of note.map.steps) {
    const refs = renderRefs(step.refs);
    const right = [step.basis, refs].filter(Boolean).join(" ");
    lines.push(`| ${step.id} ${step.reason} | ${right} |`);
  }
  lines.push("");
  lines.push("## 三、关键概念");
  for (const concept of note.concepts) {
    lines.push(`- **${concept.term}**：${concept.explanation}`);
  }
  lines.push("");
  lines.push("## 四、方法与材料");
  lines.push(`- **论证/研究方法**：${note.method}`);
  lines.push(`- **材料/证据**：${note.evidence}`);
  lines.push("");
  lines.push("## 五、批判评价");
  note.critique.points.forEach((point, idx) => {
    lines.push(`### ${idx + 1}. ${point.evaluation}`);
    lines.push(`- 理由：${point.reason}`);
    if (point.rebuttal) lines.push(`- 反驳/回应：${point.rebuttal}`);
    const refs = renderRefs(point.refs);
    if (refs) lines.push(`- 依据：${refs}`);
    lines.push("");
  });
  lines.push("## 六、可迁移清单");
  for (const transfer of note.transfers) {
    lines.push(`- ${transfer}`);
  }
  lines.push("");
  lines.push("## 七、总结（康奈尔笔记底部）");
  lines.push(note.thesis);
  lines.push("");
  lines.push("## 来源核验清单");
  const sortedSources = [...sources.values()].sort((a, b) =>
    Number(a.id.slice(1)) - Number(b.id.slice(1)),
  );
  for (const record of sortedSources) {
    const locator = record.locator ? `，定位：${record.locator}` : "";
    lines.push(`- ${record.id}［${record.status}］${record.title}（${record.creator}${locator}）`);
  }
  if (warnings.length > 0) {
    lines.push("");
    lines.push("> 提示：以下来源尚未核验，相关观点不得直接作为定论引用，需回查官方原文。");
    for (const warning of warnings) lines.push(`> - ${warning}`);
  }
  lines.push("");
  return lines.join("\n");
}

export function renderTsv(cards, mode) {
  const tag = `eaue-read ${mode}`.trim();
  const lines = [
    "#separator:tab",
    "#html:false",
    "#columns:Front\tBack\tTags",
  ];
  for (const card of cards) {
    lines.push([card.front, card.back, tag].join("\t"));
  }
  return lines.join("\n") + "\n";
}

export function buildJson(note, sources, warnings) {
  const sortedSources = [...sources.values()].sort((a, b) =>
    Number(a.id.slice(1)) - Number(b.id.slice(1)),
  );
  return {
    skill: "eaue-read",
    title: note.title,
    mode: note.mode,
    meta: note.meta,
    question: note.question,
    thesis: note.thesis,
    method: note.method,
    evidence: note.evidence,
    map: note.map,
    concepts: note.concepts,
    critique: note.critique,
    transfers: note.transfers,
    cards: note.cards.map((card) => ({ ...card, tags: `eaue-read ${note.mode}`.trim() })),
    sources: sortedSources,
    warnings,
    stats: {
      steps: note.map.steps.length,
      concepts: note.concepts.length,
      critiquePoints: note.critique.points.length,
      cards: note.cards.length,
      transfers: note.transfers.length,
    },
  };
}

// ---------- 任务目录编排 ----------

export function readTask(dir) {
  const notesPath = join(dir, "notes.md");
  const sourcesPath = join(dir, "sources.md");
  if (!existsSync(notesPath)) throw new ValidationError("任务目录缺少 notes.md");
  if (!existsSync(sourcesPath)) throw new ValidationError("任务目录缺少 sources.md");
  const notesText = readFileSync(notesPath, "utf8");
  const sourcesText = readFileSync(sourcesPath, "utf8");
  const sourcePath = join(dir, "source.md");
  const sourceText = existsSync(sourcePath) ? readFileSync(sourcePath, "utf8") : "";
  return { notesText, sourcesText, sourceText };
}

export function compileTask(dir) {
  const { notesText, sourcesText } = readTask(dir);
  const note = parseNotes(notesText);
  const sources = parseSources(sourcesText);
  const warnings = validate(note, sources);
  return {
    note,
    sources,
    warnings,
    markdown: renderMarkdown(note, sources, warnings),
    tsv: renderTsv(note.cards, note.mode),
    json: buildJson(note, sources, warnings),
  };
}
