// eaue-cite 引注校对：解析、硬门槛校验与交付物渲染。
// 只用 node: 内置模块；不联网；不依赖当前工作目录；不生成时间戳。

export const KINDS = new Set(["book", "journal", "case", "statute", "web"]);

export const KIND_LABELS = {
  book: "专著",
  journal: "期刊论文",
  case: "裁判文书",
  statute: "法律法规",
  web: "网络资源",
};

// 各类类型必备字段。statute 取 version 或 clause 至少一项。
export const REQUIRED_FIELDS = {
  book: ["authors", "title", "publisher", "year", "pages"],
  journal: ["authors", "title", "container", "year", "issue", "pages"],
  case: ["title", "case_no", "court", "year"],
  statute: ["title"],
  web: ["title", "container", "url", "accessed"],
};

// norm 中必须出现值的关键要素（按类型）。
export const NORM_FIELDS = {
  book: ["authors", "title", "year", "pages"],
  journal: ["authors", "title", "year", "pages"],
  case: ["title", "case_no", "year"],
  statute: ["title"],
  web: ["title", "url", "accessed"],
};

const STATUTE_ALT = ["version", "clause"];

const STATUSES = new Set(["verified", "unverified", "not_found"]);
const LEDGER_COLUMNS = [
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

const ARG_RE = /\{([^{}]*)\}/g;
const REF_RE = /\[S(\d+)(?:@([^\]]*))?\]/g;
const FN_RE = /\[\^(\d+)\]/g;

function argsOf(line) {
  const out = [];
  let m;
  ARG_RE.lastIndex = 0;
  while ((m = ARG_RE.exec(line)) !== null) out.push(m[1].trim());
  return out;
}

export function refsOf(text) {
  const refs = [];
  let m;
  REF_RE.lastIndex = 0;
  while ((m = REF_RE.exec(text)) !== null) {
    refs.push({ id: `S${m[1]}`, locator: (m[2] ?? "").trim() });
  }
  return refs;
}

// ---------- 台账解析 ----------

function splitRow(line) {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((s) => s.trim());
}

export function parseLedger(text) {
  const rows = [];
  const errors = [];
  const lines = (text ?? "").split(/\r?\n/);
  const tableLines = lines.filter((l) => l.trim().startsWith("|"));

  if (tableLines.length === 0) {
    errors.push("sources.md 缺少台账表格");
    return { sources: new Map(), errors };
  }

  const header = splitRow(tableLines[0]);
  if (header.length !== LEDGER_COLUMNS.length || header.some((h, i) => h !== LEDGER_COLUMNS[i])) {
    errors.push(`台账表头必须为：${LEDGER_COLUMNS.join(" | ")}`);
  }

  for (const line of tableLines.slice(2)) {
    const cells = splitRow(line);
    if (cells.length !== LEDGER_COLUMNS.length) {
      errors.push(`台账行列数不为 ${LEDGER_COLUMNS.length}：${line.trim()}`);
      continue;
    }
    const [id, kind, title, creator, date, container, locator, url, status, note] = cells;
    if (!/^S\d+$/.test(id)) errors.push(`台账编号非法：${id || "（空）"}`);
    if (!STATUSES.has(status)) errors.push(`核验状态非法：${id} ${status || "（空）"}`);
    if (!title) errors.push(`来源标题为空：${id}`);
    rows.push({ id, kind, title, creator, date, container, locator, url, status, note });
  }

  const sources = new Map(rows.map((r) => [r.id, r]));
  return { sources, errors };
}

// ---------- 文稿解析 ----------

export function extractFootnotes(text) {
  const order = [];
  const replaced = (text ?? "").replace(FN_RE, (_, n) => {
    order.push(Number(n));
    return `⟦FN${n}⟧`;
  });
  const isolated = replaced.includes("[^");
  return { order, isolated };
}

// ---------- refs.md 解析 ----------

function parseMeta(line) {
  const fields = {};
  for (const arg of argsOf(line)) {
    const eq = arg.indexOf("=");
    if (eq > 0) {
      const key = arg.slice(0, eq).trim();
      const value = arg.slice(eq + 1).trim();
      fields[key] = value;
    }
  }
  return fields;
}

export function parseRefs(text) {
  const notes = new Map();
  const issues = new Map();
  const unknown = [];

  const noteRe = /^\\note\{(N\d+)\}\{kind=(\w+)\}\{(.*)\}/;
  const metaRe = /^\\meta\{(N\d+)\}/;
  const normRe = /^\\norm\{(N\d+)\}\{(.*)\}/;
  const issueRe = /^\\issue\{(N\d+)\}\{(.*)\}\{(.*)\}/;

  for (const raw of (text ?? "").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;

    let m = noteRe.exec(line);
    if (m) {
      const [, id, kind, rawText] = m;
      notes.set(id, { id, num: Number(id.slice(1)), kind, raw: rawText, fields: {}, norm: "" });
      continue;
    }
    m = metaRe.exec(line);
    if (m) {
      const note = notes.get(m[1]);
      if (note) note.fields = parseMeta(line);
      else unknown.push(`\\meta 引用了不存在的 ${m[1]}`);
      continue;
    }
    m = normRe.exec(line);
    if (m) {
      const note = notes.get(m[1]);
      if (note) note.norm = m[2].trim();
      else unknown.push(`\\norm 引用了不存在的 ${m[1]}`);
      continue;
    }
    m = issueRe.exec(line);
    if (m) {
      const [, id, description, suggestion] = m;
      if (!issues.has(id)) issues.set(id, []);
      issues.get(id).push({ description: description.trim(), suggestion: suggestion.trim() });
      continue;
    }
    if (/^\\[a-z]/.test(line)) unknown.push(`未识别命令 ${line.slice(0, 12)}`);
  }

  return { notes, issues, unknown };
}

// ---------- 校验 ----------

export function missingRequired(kind, fields) {
  const missing = REQUIRED_FIELDS[kind].filter((f) => !fields[f]);
  if (kind === "statute") {
    const hasAlt = STATUTE_ALT.some((f) => fields[f]);
    if (!hasAlt) missing.push("version 或 clause");
  }
  return missing;
}

export function validate(parsed, ledger, manuscriptText) {
  const errors = [];
  const warnings = [];
  const { notes, issues, unknown } = parsed;
  const { sources } = ledger;

  if (unknown.length) errors.push(...unknown);

  const bodyNums = extractFootnotes(manuscriptText).order;
  const bodySet = new Set(bodyNums);
  const noteNums = [...notes.values()].map((n) => n.num);
  const noteSet = new Set(noteNums);

  // 一一对应
  for (const num of noteNums) {
    if (!bodySet.has(num)) errors.push(`台账登记的引注 N${num} 未在正文出现`);
  }
  for (const num of bodyNums) {
    if (!noteSet.has(num)) errors.push(`正文脚注 [^${num}] 在 refs.md 中无对应 \\note`);
  }

  // 编号连续
  const union = [...new Set([...bodyNums, ...noteNums])].sort((a, b) => a - b);
  for (let i = 0; i < union.length; i += 1) {
    if (union[i] !== i + 1) {
      errors.push(`脚注编号未从 1 连续排列：在 N${union[i]} 处跳号`);
      break;
    }
  }

  // 逐条引注校验
  for (const note of notes.values()) {
    if (!KINDS.has(note.kind)) {
      errors.push(`${note.id} 类型非法：${note.kind || "（空）"}，取值限于 book/journal/case/statute/web`);
      continue;
    }
    const hasIssue = issues.has(note.id);
    const missing = missingRequired(note.kind, note.fields);
    for (const f of missing) {
      const msg = `${note.id}（${KIND_LABELS[note.kind]}）必备字段缺失：${f}`;
      if (hasIssue) warnings.push(`${msg}；已由 \\issue 登记，待作者补全`);
      else errors.push(`${msg}；如确属待补，请用 \\issue 登记`);
    }

    if (!note.norm) {
      errors.push(`${note.id} 缺少 \\norm 规范化引注`);
      continue;
    }
    for (const f of NORM_FIELDS[note.kind]) {
      const value = note.fields[f];
      if (value && !note.norm.includes(value)) {
        errors.push(`${note.id} 的 \\norm 未包含关键要素 ${f}（值：${value}）`);
      }
    }
    if (note.kind === "statute") {
      const alt = STATUTE_ALT.find((f) => note.fields[f]);
      if (alt && !note.norm.includes(note.fields[alt])) {
        errors.push(`${note.id} 的 \\norm 未包含法律版本/条款要素 ${alt}`);
      }
    }
  }

  // 孤立脚注标记
  if (extractFootnotes(manuscriptText).isolated) {
    errors.push("正文存在孤立的未闭合或未编号 [^ 残片");
  }

  // 台账引用校验
  const referenced = new Set();
  for (const ref of refsOf(manuscriptText)) referenced.add(ref.id);
  for (const note of notes.values()) {
    for (const ref of refsOf(note.raw)) referenced.add(ref.id);
  }
  for (const id of referenced) {
    const source = sources.get(id);
    if (!source) {
      errors.push(`正文引用的来源 ${id} 不在 sources.md 台账中`);
    } else if (source.status === "not_found") {
      errors.push(`来源 ${id} 状态为 not_found，不得在正文中作为依据使用`);
    } else if (source.status === "unverified") {
      warnings.push(`来源 ${id}（${source.title}）尚未核验，引用内容待查原文`);
    }
  }

  return { errors, warnings };
}

// ---------- 交付物渲染 ----------

export function render(parsed, ledger, style, manuscriptText) {
  const { notes, issues } = parsed;
  const { sources } = ledger;
  const sourceList = [...sources.values()];
  const unverified = sourceList.filter((s) => s.status === "unverified");
  const notFound = sourceList.filter((s) => s.status === "not_found");

  // 参考文献按正文首次出现顺序编号
  const order = [];
  for (const note of notes.values()) {
    if (!order.includes(note.num)) order.push(note.num);
  }
  const noteByNum = new Map([...notes.values()].map((n) => [n.num, n]));

  const styleLabel = style === "gbt7714" ? "GB/T 7714 顺序编码制" : "《法学引注手册》第二版";

  const issueRows = [];
  for (const [id, list] of issues) {
    for (const item of list) {
      issueRows.push({ id, kind: "要素待补", description: item.description, suggestion: item.suggestion });
    }
  }

  // 校对报告
  const report = [];
  report.push("# 引注校对报告");
  report.push("");
  report.push(`> 体例：${styleLabel}`);
  report.push(`> 引注 ${notes.size} 条｜登记问题 ${issueRows.length} 条｜未核验来源 ${unverified.length} 条`);
  report.push("");

  report.push("## 一、检查总览");
  report.push("");
  report.push(`- 正文脚注与台账一一对应：通过（N1–N${notes.size}）`);
  report.push(`- 编号连续：通过`);
  report.push(`- 类型合法：通过（${[...new Set([...notes.values()].map((n) => KIND_LABELS[n.kind]))].join("、")}）`);
  report.push(`- 必备字段：${issueRows.length ? "存在已登记的待补要素，见下表" : "齐全"}`);
  report.push(`- 规范要素：通过`);
  report.push(`- 台账合规：通过`);
  report.push("");

  report.push("## 二、逐条问题");
  report.push("");
  if (issueRows.length === 0) {
    report.push("本次校对未发现需登记的问题。");
  } else {
    report.push("| 编号 | 类别 | 说明 | 建议 |");
    report.push("|---|---|---|---|");
    for (const row of issueRows) {
      report.push(`| ${row.id} | ${row.kind} | ${row.description} | ${row.suggestion} |`);
    }
  }
  report.push("");

  report.push("## 三、参考文献表");
  report.push("");
  order.forEach((num, i) => {
    const note = noteByNum.get(num);
    report.push(`${i + 1}. ${note.norm}`);
  });
  report.push("");

  if (unverified.length) {
    report.push(`未核验来源 ${unverified.length} 条：${unverified.map((s) => s.id).join("、")}；引用内容须回到官方原文复核后再使用。`);
    report.push("");
  }
  if (notFound.length) {
    report.push(`未找到原文的来源 ${notFound.length} 条：${notFound.map((s) => s.id).join("、")}；未作为依据引用。`);
    report.push("");
  }

  // 规范化文稿：脚注标记替换为括号编号，文末附参考文献表
  const normalized = [];
  for (const raw of (manuscriptText ?? "").split(/\r?\n/)) {
    normalized.push(raw.replace(FN_RE, (_, n) => `[${n}]`));
  }
  normalized.push("");
  normalized.push("## 参考文献");
  normalized.push("");
  order.forEach((num, i) => {
    const note = noteByNum.get(num);
    normalized.push(`[${i + 1}] ${note.norm}`);
  });
  normalized.push("");

  const json = {
    skill: "eaue-cite",
    style,
    styleLabel,
    notes: [...notes.values()].map((n) => ({
      id: n.id,
      kind: n.kind,
      kindLabel: KIND_LABELS[n.kind],
      fields: n.fields,
      norm: n.norm,
      issues: issues.get(n.id) ?? [],
    })),
    issues: issueRows,
    referenceOrder: order,
    unverified: unverified.map((s) => s.id),
    not_found: notFound.map((s) => s.id),
    totals: { notes: notes.size, issues: issueRows.length, unverified: unverified.length },
  };

  return { report: report.join("\n"), manuscript: normalized.join("\n"), json };
}
