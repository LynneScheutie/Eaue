// eaue-memo 法律研究备忘录：解析、硬门槛校验与交付物渲染。
// 只用 node: 内置模块；不联网；不依赖当前工作目录；不生成时间戳内容。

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

export function refsOf(text) {
  const refs = [];
  let m;
  REF_RE.lastIndex = 0;
  while ((m = REF_RE.exec(text)) !== null) {
    refs.push({ id: `S${m[1]}`, locator: (m[2] ?? "").trim() });
  }
  return refs;
}

// 日期校验：接受 YYYY-MM-DD，且为真实日历日期；非法返回 null。
export function normalizeDate(value) {
  const v = (value ?? "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const [y, mo, d] = v.split("-").map(Number);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const stamp = new Date(y, mo - 1, d);
  if (stamp.getFullYear() !== y || stamp.getMonth() !== mo - 1 || stamp.getDate() !== d) return null;
  return v;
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

// ---------- memo.md 解析 ----------

const SECTION_HEADERS = new Set(["facts", "analysis", "limits", "next"]);

export function parseMemo(text) {
  const out = {
    to: "",
    from: "",
    date: "",
    re: "",
    questions: [],
    answers: [],
    facts: [],
    rules: [],
    applies: [],
    counters: [],
    conclusions: [],
    limits: "",
    next: "",
  };
  let section = null;

  const appendSectionText = (sec, line) => {
    if (sec === "limits") out.limits = out.limits ? `${out.limits}\n${line}` : line;
    else if (sec === "next") out.next = out.next ? `${out.next}\n${line}` : line;
  };

  for (const raw of (text ?? "").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const cmdMatch = /^\\([a-z]+)/.exec(line);
    if (!cmdMatch) {
      if (section) appendSectionText(section, line);
      continue;
    }
    const cmd = cmdMatch[1];
    if (SECTION_HEADERS.has(cmd)) {
      section = cmd;
      continue;
    }

    const args = argsOf(line);
    switch (cmd) {
      case "to":
        out.to = args[0] ?? "";
        break;
      case "from":
        out.from = args[0] ?? "";
        break;
      case "date":
        out.date = args[0] ?? "";
        break;
      case "re":
        out.re = args[0] ?? "";
        break;
      case "question":
        out.questions.push({ id: args[0] ?? "", text: args[1] ?? "" });
        break;
      case "answer":
        out.answers.push({ id: args[0] ?? "", text: args[1] ?? "" });
        break;
      case "fact":
        out.facts.push({
          id: args[0] ?? "",
          text: args[1] ?? "",
          refs: refsOf(line),
        });
        break;
      case "rule":
        out.rules.push({
          qid: args[0] ?? "",
          rule: args[1] ?? "",
          basis: args[2] ?? "",
          refs: refsOf(line),
        });
        break;
      case "apply":
        out.applies.push({ qid: args[0] ?? "", text: args[1] ?? "", refs: refsOf(line) });
        break;
      case "counter":
        out.counters.push({ qid: args[0] ?? "", opposite: args[1] ?? "", response: args[2] ?? "" });
        break;
      case "conclusion":
        out.conclusions.push({ qid: args[0] ?? "", text: args[1] ?? "" });
        break;
      default:
        out.unknown = (out.unknown ?? []).concat([`未识别命令 \\${cmd}`]);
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
  if (nums.some(Number.isNaN)) return { ok: false, reason: "编号格式非法" };
  for (let i = 0; i < nums.length; i += 1) {
    if (nums[i] !== i + 1) return { ok: false, reason: `${prefix} 编号未从 1 连续排列` };
  }
  return { ok: true };
}

// ---------- 校验 ----------

export function validate(parsed, ledger) {
  const errors = [];
  const warnings = [];
  const { sources } = ledger;

  if (parsed.unknown) errors.push(...parsed.unknown);

  if (!parsed.to) errors.push("缺少 \\to{收件人}");
  if (!parsed.from) errors.push("缺少 \\from{撰写人}");
  if (!parsed.re) errors.push("缺少 \\re{主题}");
  if (!parsed.date) {
    errors.push("缺少 \\date{YYYY-MM-DD}");
  } else if (normalizeDate(parsed.date) === null) {
    errors.push(`日期格式应为 YYYY-MM-DD 且为真实日期：${parsed.date}`);
  }

  if (parsed.questions.length === 0) errors.push("至少需要一条 \\question{Q1}{问题}");
  const qCheck = continuousIds(parsed.questions.map((q) => q.id), "Q");
  if (!qCheck.ok) errors.push(`争点编号：${qCheck.reason}`);
  for (const q of parsed.questions) {
    if (!q.text) errors.push(`争点 ${q.id} 问题表述为空`);
  }

  if (parsed.answers.length === 0) errors.push("至少需要一条 \\answer{Q1}{简要结论}");
  const answerIds = new Set(parsed.answers.map((a) => a.id));
  for (const q of parsed.questions) {
    if (!answerIds.has(q.id)) errors.push(`争点 ${q.id} 缺少对应的 \\answer{}`);
  }
  for (const a of parsed.answers) {
    if (!a.text) errors.push(`争点 ${a.id} 的简要结论为空`);
  }

  if (parsed.facts.length === 0) errors.push("\\facts{} 下至少需要一条 \\fact{}");
  for (const f of parsed.facts) {
    if (!f.id || !f.text) errors.push(`\\fact{F1}{事实} 编号与事实内容不能为空`);
  }

  const qIds = new Set(parsed.questions.map((q) => q.id));
  const groupByQ = (rows) => {
    const map = new Map(qIds && [...qIds].map((id) => [id, []]));
    for (const row of rows) {
      if (map.has(row.qid)) map.get(row.qid).push(row);
      else errors.push(`分析条目引用的争点 ${row.qid} 不存在`);
    }
    return map;
  };

  const rulesByQ = groupByQ(parsed.rules);
  const appliesByQ = groupByQ(parsed.applies);
  const countersByQ = groupByQ(parsed.counters);
  const conclusionsByQ = groupByQ(parsed.conclusions);

  for (const q of parsed.questions) {
    const rules = rulesByQ.get(q.id) ?? [];
    const applies = appliesByQ.get(q.id) ?? [];
    const counters = countersByQ.get(q.id) ?? [];
    const conclusions = conclusionsByQ.get(q.id) ?? [];
    if (rules.length === 0) errors.push(`争点 ${q.id} 至少需要一条 \\rule{}`);
    if (applies.length === 0) errors.push(`争点 ${q.id} 至少需要一条 \\apply{}`);
    if (counters.length === 0) errors.push(`争点 ${q.id} 至少需要一条 \\counter{}`);
    if (conclusions.length === 0) errors.push(`争点 ${q.id} 至少需要一条 \\conclusion{}`);
  }

  for (const rule of parsed.rules) {
    if (!rule.rule) errors.push(`\\rule{${rule.qid}} 规则表述为空`);
    const basisHasRef = /\[S\d+/.test(rule.basis);
    const hasPending = rule.basis.includes("待核验");
    if (!basisHasRef && !hasPending) {
      errors.push(`\\rule{${rule.qid}} 的依据必须含 [S#@] 标记或字面「待核验」`);
    }
  }
  for (const apply of parsed.applies) {
    if (!apply.text) errors.push(`\\apply{${apply.qid}} 涵摄分析为空`);
  }
  for (const counter of parsed.counters) {
    if (!counter.opposite) errors.push(`\\counter{${counter.qid}} 反方/不利权威为空`);
    if (!counter.response) errors.push(`\\counter{${counter.qid}} 我方回应为空`);
  }
  for (const conclusion of parsed.conclusions) {
    if (!conclusion.text) errors.push(`\\conclusion{${conclusion.qid}} 本争点结论为空`);
  }

  if (!parsed.limits.trim()) errors.push("\\limits{}（局限与未决问题）不能为空");
  if (!parsed.next.trim()) errors.push("\\next{}（下一步建议）不能为空");

  // 来源引用校验
  const referenced = new Set();
  const collectRefs = (text) => {
    for (const ref of refsOf(text)) referenced.add(ref.id);
  };
  for (const q of parsed.questions) collectRefs(q.text);
  for (const a of parsed.answers) collectRefs(a.text);
  for (const f of parsed.facts) for (const ref of f.refs) referenced.add(ref.id);
  for (const rule of parsed.rules) for (const ref of rule.refs) referenced.add(ref.id);
  for (const apply of parsed.applies) {
    for (const ref of apply.refs) referenced.add(ref.id);
    collectRefs(apply.text);
  }
  for (const counter of parsed.counters) {
    collectRefs(counter.opposite);
    collectRefs(counter.response);
  }
  for (const conclusion of parsed.conclusions) collectRefs(conclusion.text);
  collectRefs(parsed.limits);
  collectRefs(parsed.next);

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

function sourceLine(source) {
  const loc = source.locator ? `｜定位：${source.locator}` : "";
  return `- ${source.id}｜${source.kind}｜${source.title}${loc}｜核验状态：${source.status}`;
}

export function render(parsed, ledger) {
  const { sources } = ledger;
  const sourceList = [...sources.values()];
  const unverified = sourceList.filter((s) => s.status === "unverified");
  const notFound = sourceList.filter((s) => s.status === "not_found");

  const md = [];
  md.push(`# 法律研究备忘录｜${parsed.re}`);
  md.push("");
  md.push(`- To（收件人）：${parsed.to}`);
  md.push(`- From（撰写人）：${parsed.from}`);
  md.push(`- Date（日期）：${parsed.date}`);
  md.push(`- Re（主题）：${parsed.re}`);
  md.push("");

  md.push("## 一、Question Presented（问题陈述）");
  md.push("");
  for (const q of parsed.questions) {
    md.push(`- ${q.id}：${q.text}`);
  }
  md.push("");

  md.push("## 二、Brief Answer（简要结论）");
  md.push("");
  for (const a of parsed.answers) {
    md.push(`- ${a.id}：${a.text}`);
  }
  md.push("");

  md.push("## 三、Facts（事实）");
  md.push("");
  for (const f of parsed.facts) {
    md.push(`- ${f.id}：${f.text}`);
  }
  md.push("");

  md.push("## 四、Discussion（逐争点分析）");
  md.push("");
  for (const q of parsed.questions) {
    md.push(`### ${q.id}｜${q.text}`);
    md.push("");
    md.push("**规则（Rule）**");
    md.push("");
    for (const rule of parsed.rules.filter((r) => r.qid === q.id)) {
      md.push(`- ${rule.rule}（依据：${rule.basis || "待核验"}）`);
    }
    md.push("");
    md.push("**适用（Application）**");
    md.push("");
    for (const apply of parsed.applies.filter((r) => r.qid === q.id)) {
      md.push(`- ${apply.text}`);
    }
    md.push("");
    md.push("**反方意见与回应（Counterargument）**");
    md.push("");
    for (const counter of parsed.counters.filter((r) => r.qid === q.id)) {
      md.push(`- 反方/不利权威：${counter.opposite}`);
      md.push(`  - 我方回应：${counter.response}`);
    }
    md.push("");
    md.push("**本争点结论（Conclusion）**");
    md.push("");
    for (const conclusion of parsed.conclusions.filter((r) => r.qid === q.id)) {
      md.push(`- ${conclusion.text}`);
    }
    md.push("");
  }

  md.push("## 五、局限与未决问题");
  md.push("");
  md.push(parsed.limits);
  md.push("");

  md.push("## 六、下一步建议");
  md.push("");
  md.push(parsed.next);
  md.push("");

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

  const json = {
    to: parsed.to,
    from: parsed.from,
    date: parsed.date,
    re: parsed.re,
    questions: parsed.questions,
    answers: parsed.answers,
    facts: parsed.facts,
    analysis: {
      rules: parsed.rules,
      applies: parsed.applies,
      counters: parsed.counters,
      conclusions: parsed.conclusions,
    },
    limits: parsed.limits,
    next: parsed.next,
    sources: sourceList.map((s) => ({ id: s.id, kind: s.kind, title: s.title, status: s.status })),
    unverified: unverified.map((s) => s.id),
    not_found: notFound.map((s) => s.id),
  };

  return { md: md.join("\n"), json };
}
