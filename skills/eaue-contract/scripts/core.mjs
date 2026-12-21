// eaue-contract 合同审阅：解析、硬门槛校验与交付物渲染。
// 只用 node: 内置模块；不联网；不依赖当前工作目录；不生成时间戳。

const STANCES = new Set(["甲方", "乙方", "中立"]);
const LEVELS = new Set(["高", "中", "低"]);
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

function argsOf(line) {
  const out = [];
  let m;
  ARG_RE.lastIndex = 0;
  while ((m = ARG_RE.exec(line)) !== null) out.push(m[1].trim());
  return out;
}

function refsOf(text) {
  const refs = [];
  let m;
  REF_RE.lastIndex = 0;
  while ((m = REF_RE.exec(text)) !== null) {
    refs.push({ id: `S${m[1]}`, locator: (m[2] ?? "").trim() });
  }
  return refs;
}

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
  "—": "-",
  "…": "...",
};

// 归一化：NFKC、去空白（含全角空格与换行）、全角标点转半角规范标点。
export function normalizeText(input) {
  return String(input ?? "")
    .normalize("NFKC")
    .replace(/[\s　]+/g, "")
    .replace(/[，、；：（）。！？“”‘’《》—…]/g, (ch) => PUNCT[ch] ?? ch);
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
    if (!KINDS.has(kind)) errors.push(`来源类型非法：${id} ${kind}`);
    if (!STATUSES.has(status)) errors.push(`核验状态非法：${id} ${status}`);
    if (!title) errors.push(`来源标题为空：${id}`);
    rows.push({ id, kind, title, creator, date, container, locator, url, status, note });
  }

  const sources = new Map(rows.map((r) => [r.id, r]));
  return { sources, errors };
}

// ---------- review.md 解析 ----------

export function parseReview(text) {
  const out = {
    contract: "",
    stance: "",
    summary: "",
    parties: [],
    clauses: [],
    risks: [],
    fixes: [],
    bases: [],
    missing: [],
    unknown: [],
  };

  for (const raw of (text ?? "").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const cmdMatch = /^\\([a-z]+)/.exec(line);
    if (!cmdMatch) {
      out.unknown.push(`无法识别的非命令行：${line.slice(0, 40)}`);
      continue;
    }
    const cmd = cmdMatch[1];
    const args = argsOf(line);
    switch (cmd) {
      case "contract":
        out.contract = args[0] ?? "";
        break;
      case "party":
        out.parties.push({ role: args[0] ?? "", info: args[1] ?? "" });
        break;
      case "stance":
        out.stance = args[0] ?? "";
        break;
      case "summary":
        out.summary = args[0] ?? "";
        break;
      case "clause":
        out.clauses.push({ id: args[0] ?? "", name: args[1] ?? "", excerpt: args[2] ?? "" });
        break;
      case "risk":
        out.risks.push({
          id: args[0] ?? "",
          level: args[1] ?? "",
          point: args[2] ?? "",
          consequence: args[3] ?? "",
        });
        break;
      case "fix":
        out.fixes.push({ id: args[0] ?? "", text: args[1] ?? "" });
        break;
      case "basis":
        out.bases.push({ id: args[0] ?? "", text: args[1] ?? "", refs: refsOf(line) });
        break;
      case "missing":
        out.missing.push({ id: args[0] ?? "", point: args[1] ?? "", suggestion: args[2] ?? "" });
        break;
      default:
        out.unknown.push(`未识别命令 \\${cmd}`);
    }
  }
  return out;
}

// ---------- 编号连续性 ----------

function continuousIds(ids, prefix) {
  const nums = ids.map((id) => {
    const m = new RegExp(`^${prefix}(\\d+)$`).exec(id);
    return m ? Number(m[1]) : NaN;
  });
  if (nums.some(Number.isNaN)) return { ok: false, reason: `${prefix} 编号格式非法` };
  for (let i = 0; i < nums.length; i += 1) {
    if (nums[i] !== i + 1) return { ok: false, reason: `${prefix} 编号未从 1 连续排列` };
  }
  return { ok: true };
}

// ---------- 校验 ----------

export function validate(parsed, ledger, contractText) {
  const errors = [];
  const warnings = [];
  const { sources } = ledger;

  if (parsed.unknown.length) errors.push(...parsed.unknown);

  if (!parsed.contract) errors.push("缺少 \\contract{} 合同名称");
  if (!STANCES.has(parsed.stance)) {
    errors.push(`\\stance{} 必须为 甲方 / 乙方 / 中立，当前为：${parsed.stance || "（空）"}`);
  }
  if (parsed.parties.length === 0) errors.push("至少需要一条 \\party{立场称谓}{主体信息}");
  for (const party of parsed.parties) {
    if (!party.role || !party.info) errors.push("\\party{立场称谓}{主体信息} 两项均不能为空");
  }
  if (!parsed.summary) errors.push("\\summary{} 总体审阅意见不能为空");

  if (parsed.clauses.length === 0) errors.push("至少需要一条 \\clause{} 条款");
  const clauseCheck = continuousIds(parsed.clauses.map((c) => c.id), "K");
  if (!clauseCheck.ok) errors.push(`条款编号：${clauseCheck.reason}`);
  const clauseIds = new Set(parsed.clauses.map((c) => c.id));
  for (const clause of parsed.clauses) {
    if (!clause.name) errors.push(`${clause.id} 条款名为空`);
    if (!clause.excerpt) errors.push(`${clause.id} 原文摘录为空`);
  }

  const risksByK = new Map();
  for (const risk of parsed.risks) {
    if (!clauseIds.has(risk.id)) {
      errors.push(`\\risk 引用的条款 ${risk.id} 不存在`);
    } else {
      risksByK.set(risk.id, [...(risksByK.get(risk.id) ?? []), risk]);
    }
    if (!LEVELS.has(risk.level)) {
      errors.push(`${risk.id} 风险级别必须为 高 / 中 / 低，当前为：${risk.level || "（空）"}`);
    }
    if (!risk.point) errors.push(`${risk.id} 风险点为空`);
    if (!risk.consequence) errors.push(`${risk.id} 可能后果为空`);
  }

  const fixesByK = new Map();
  for (const fix of parsed.fixes) {
    if (!clauseIds.has(fix.id)) {
      errors.push(`\\fix 引用的条款 ${fix.id} 不存在`);
    } else {
      fixesByK.set(fix.id, [...(fixesByK.get(fix.id) ?? []), fix]);
    }
    if (!fix.text) errors.push(`${fix.id} 修改建议为空`);
  }

  const basesByK = new Map();
  for (const basis of parsed.bases) {
    if (!clauseIds.has(basis.id)) {
      errors.push(`\\basis 引用的条款 ${basis.id} 不存在`);
    } else {
      basesByK.set(basis.id, [...(basesByK.get(basis.id) ?? []), basis]);
    }
    if (!basis.text) errors.push(`${basis.id} 法律依据为空`);
    const hasRef = basis.refs.length > 0;
    const hasPending = basis.text.includes("待核验");
    if (basis.text && !hasRef && !hasPending) {
      errors.push(`${basis.id} 依据须含 [S#@定位] 或字面「待核验」`);
    }
  }

  for (const clause of parsed.clauses) {
    const risks = risksByK.get(clause.id) ?? [];
    const fixes = fixesByK.get(clause.id) ?? [];
    const bases = basesByK.get(clause.id) ?? [];
    if (risks.length === 0) errors.push(`${clause.id} 至少需要一条风险（\\risk{}）`);
    if (fixes.length === 0) errors.push(`${clause.id} 至少需要一条修改建议（\\fix{}）`);
    if (bases.length === 0) errors.push(`${clause.id} 至少需要一条法律依据（\\basis{}）`);
    if (risks.length > bases.length) {
      errors.push(`${clause.id} 每个风险点至少对应一条 \\basis{}，当前风险 ${risks.length} 条、依据 ${bases.length} 条`);
    }
  }

  // 缺失条款
  if (parsed.missing.length === 0) errors.push("\\missing{} 至少需要一条缺失条款");
  const missingCheck = continuousIds(parsed.missing.map((m) => m.id), "M");
  if (!missingCheck.ok) errors.push(`缺失条款编号：${missingCheck.reason}`);
  for (const miss of parsed.missing) {
    if (!miss.point) errors.push(`${miss.id} 缺失条款表述为空`);
    if (!miss.suggestion) errors.push(`${miss.id} 补充建议为空`);
  }

  // 台账引用校验
  const referenced = new Set();
  for (const basis of parsed.bases) {
    for (const ref of basis.refs) referenced.add(ref.id);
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

  // 原文摘录归一化匹配
  const normalizedContract = normalizeText(contractText);
  for (const clause of parsed.clauses) {
    if (!clause.excerpt) continue;
    const normalizedExcerpt = normalizeText(clause.excerpt);
    if (!normalizedContract.includes(normalizedExcerpt)) {
      errors.push(`${clause.id} 的原文摘录在 contract.txt 中未找到`);
    }
  }

  return { errors, warnings };
}

// ---------- 交付物渲染 ----------

const LEVEL_ORDER = { 高: 0, 中: 1, 低: 2 };

function sourceLine(source) {
  const loc = source.locator ? `｜定位：${source.locator}` : "";
  return `- ${source.id}｜${source.kind}｜${source.title}${loc}｜核验状态：${source.status}`;
}

export function render(parsed, ledger) {
  const { sources } = ledger;
  const sourceList = [...sources.values()];
  const unverified = sourceList.filter((s) => s.status === "unverified");
  const notFound = sourceList.filter((s) => s.status === "not_found");

  const partiesText = parsed.parties.map((p) => `${p.role}：${p.info}`).join("；");
  const stanceLabel = parsed.stance === "中立" ? "中立审阅" : `站在${parsed.stance}立场`;

  // 风险总表：高 → 中 → 低，同级按 K 编号
  const riskRows = parsed.risks
    .map((risk) => {
      const clause = parsed.clauses.find((c) => c.id === risk.id);
      const basis = parsed.bases.filter((b) => b.id === risk.id);
      const basisText = basis
        .map((b) => (b.refs.length ? b.refs.map((r) => `[${r.id}${r.locator ? `@${r.locator}` : ""}]`).join("") : "待核验"))
        .join("；");
      return { risk, clause: clause ?? null, basisText, num: Number((/^K(\d+)$/.exec(risk.id) ?? [])[1] ?? 0) };
    })
    .sort((a, b) => LEVEL_ORDER[a.risk.level] - LEVEL_ORDER[b.risk.level] || a.num - b.num);

  const md = [];
  md.push(`# 合同审查意见书：${parsed.contract}`);
  md.push("");
  md.push(`> 审阅立场：${stanceLabel}｜当事人：${partiesText}`);
  md.push("");

  md.push("## 一、总体审阅意见");
  md.push("");
  md.push(parsed.summary);
  md.push("");

  md.push("## 二、风险总表（按高 / 中 / 低排序）");
  md.push("");
  md.push("| 编号 | 条款 | 风险点 | 可能后果 | 级别 | 依据 |");
  md.push("|---|---|---|---|---|---|");
  for (const row of riskRows) {
    const clauseName = row.clause ? row.clause.name : row.risk.id;
    md.push(
      `| ${row.risk.id} | ${clauseName} | ${row.risk.point} | ${row.risk.consequence} | ${row.risk.level} | ${row.basisText} |`,
    );
  }
  md.push("");

  md.push("## 三、逐条条款分析");
  md.push("");
  for (const clause of parsed.clauses) {
    const risks = parsed.risks.filter((r) => r.id === clause.id);
    const fixes = parsed.fixes.filter((f) => f.id === clause.id);
    const bases = parsed.bases.filter((b) => b.id === clause.id);
    md.push(`### ${clause.id}｜${clause.name}`);
    md.push("");
    md.push(`**原文摘录**：${clause.excerpt}`);
    md.push("");
    md.push("**风险分析**：");
    for (const risk of risks) {
      md.push(`- 〔${risk.level}〕${risk.point}；可能后果：${risk.consequence}`);
    }
    md.push("");
    md.push("**法律依据**：");
    for (const basis of bases) {
      const refText = basis.refs.length
        ? basis.refs.map((r) => `[${r.id}${r.locator ? `@${r.locator}` : ""}]`).join("")
        : "待核验";
      md.push(`- ${basis.text} ${refText}`);
    }
    md.push("");
    md.push("**修改建议与示范条文**：");
    for (const fix of fixes) {
      md.push(`- ${fix.text}`);
    }
    md.push("");
  }

  md.push("## 四、缺失条款清单");
  md.push("");
  for (const miss of parsed.missing) {
    md.push(`- ${miss.id}｜缺失点：${miss.point}；建议：${miss.suggestion}`);
  }
  md.push("");

  md.push("## 五、谈判优先级建议");
  md.push("");
  const priority = [
    { level: "高", label: "签署前必谈" },
    { level: "中", label: "争取补充明确" },
    { level: "低", label: "记录提示，文本完善时补正" },
  ];
  let step = 1;
  for (const group of priority) {
    const rows = riskRows.filter((r) => r.risk.level === group.level);
    if (rows.length === 0) continue;
    md.push(`**${group.label}（${group.level}风险）**：`);
    for (const row of rows) {
      md.push(`${step}. ${row.risk.id}（${row.clause ? row.clause.name : ""}）：${row.risk.point}`);
      step += 1;
    }
    md.push("");
  }

  md.push("## 来源与核验状态");
  md.push("");
  for (const source of sourceList) md.push(sourceLine(source));
  if (unverified.length) {
    md.push("");
    md.push(`未核验来源 ${unverified.length} 条：${unverified.map((s) => s.id).join("、")}；引用内容须回到官方原文复核后再使用。`);
  }
  if (notFound.length) {
    md.push("");
    md.push(`未找到原文的来源 ${notFound.length} 条：${notFound.map((s) => s.id).join("、")}；未作为依据引用。`);
  }
  md.push("");
  md.push("> 本意见书为学习辅助，不构成法律意见；法条、案号、文献以官方文本为准。");
  md.push("");

  const json = {
    contract: parsed.contract,
    stance: parsed.stance,
    parties: parsed.parties,
    summary: parsed.summary,
    clauses: parsed.clauses,
    risks: parsed.risks,
    fixes: parsed.fixes,
    bases: parsed.bases,
    missing: parsed.missing,
    risk_order: riskRows.map((r) => r.risk.id),
    sources: sourceList.map((s) => ({ id: s.id, kind: s.kind, title: s.title, status: s.status })),
    unverified: unverified.map((s) => s.id),
    not_found: notFound.map((s) => s.id),
  };

  return { md: md.join("\n"), json };
}
