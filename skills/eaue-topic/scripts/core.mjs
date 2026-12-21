// eaue-topic 选题与文献综述：解析、打分、硬门槛校验与交付物渲染。
// 只用 node: 内置模块；不联网；不依赖当前工作目录；不生成时间戳内容。

const CAND_MIN = 5;
const CAND_MAX = 8;
const LIT_MIN = 6;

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

export const DEFAULT_WEIGHTS = { n: 0.3, f: 0.3, d: 0.25, w: 0.15 };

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

function splitRow(line) {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((s) => s.trim());
}

// ---------- 台账解析 ----------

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

// ---------- 权重 ----------

// 解析 --weights n,f,d,w：四个非负数字，内部归一化；非法时返回错误。
export function normalizeWeights(raw) {
  if (raw === undefined || raw === null || raw === "") {
    return { weights: { ...DEFAULT_WEIGHTS }, error: null };
  }
  const parts = String(raw).split(",").map((s) => s.trim());
  if (parts.length !== 4) {
    return { weights: null, error: "权重必须为四个非负数字，以逗号分隔：n,f,d,w" };
  }
  const nums = parts.map((p) => Number(p));
  if (nums.some((x) => !Number.isFinite(x) || x < 0)) {
    return { weights: null, error: "权重必须为非负数字，且不能为 NaN 或无穷" };
  }
  const sum = nums.reduce((a, b) => a + b, 0);
  if (sum === 0) {
    return { weights: null, error: "四个权重不能同时为 0" };
  }
  const [n, f, d, w] = nums;
  return { weights: { n: n / sum, f: f / sum, d: d / sum, w: w / sum }, error: null };
}

function round4(x) {
  return Number(x.toFixed(4));
}

// 单候选得分：0.3×新颖性 + 0.3×可行性 + 0.25×资料可得性 + 0.15×(6−写作难度)；
// 自定义权重按归一化后同公式代入。
export function scoreCandidate(c, weights) {
  const raw =
    weights.n * c.novelty +
    weights.f * c.feasibility +
    weights.d * c.availability +
    weights.w * (6 - c.difficulty);
  return round4(raw / (weights.n + weights.f + weights.d + weights.w));
}

// 排序：得分降序；同分按 T 编号升序稳定排序。
export function rankCandidates(candidates, weights) {
  return candidates
    .map((c) => ({ ...c, score: scoreCandidate(c, weights) }))
    .sort((a, b) => b.score - a.score || a.num - b.num);
}

// ---------- topics.md 解析 ----------

export function parseTopics(text) {
  const candidates = [];
  const errors = [];
  for (const raw of (text ?? "").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || !line.startsWith("\\cand{")) continue;
    const args = argsOf(line);
    if (args.length !== 7) {
      errors.push(`\\cand 参数应为 7 个（编号/题目/新颖性/可行性/资料可得性/写作难度/说明），当前 ${args.length} 个：${line}`);
      continue;
    }
    const [id, title, novelty, feasibility, availability, difficulty, note] = args;
    const numMatch = /^T(\d+)$/.exec(id);
    if (!numMatch) {
      errors.push(`候选编号非法：${id || "（空）"}，应为 T1、T2…`);
      continue;
    }
    const nums = [novelty, feasibility, availability, difficulty].map((v) => Number(v));
    if (nums.some((x) => !Number.isInteger(x) || x < 1 || x > 5)) {
      errors.push(`${id} 四个评分必须是 1–5 的整数：${novelty}/${feasibility}/${availability}/${difficulty}`);
      continue;
    }
    if (!title) errors.push(`${id} 题目为空`);
    candidates.push({
      id,
      num: Number(numMatch[1]),
      title,
      novelty: nums[0],
      feasibility: nums[1],
      availability: nums[2],
      difficulty: nums[3],
      note,
    });
  }
  return { candidates, errors };
}

// ---------- literature.md 解析 ----------

export function parseLiterature(text) {
  const entries = [];
  const errors = [];
  for (const raw of (text ?? "").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || !line.startsWith("\\lit{")) continue;
    const args = argsOf(line);
    if (args.length !== 10) {
      errors.push(`\\lit 参数应为 10 个（编号/作者/题名/出处/年份/类型/核心观点/方法/与本题关系/缺口），当前 ${args.length} 个：${line}`);
      continue;
    }
    const [id, author, title, container, year, type, view, method, relation, gap] = args;
    if (!/^L\d+$/.test(id)) {
      errors.push(`文献编号非法：${id || "（空）"}，应为 L1、L2…`);
      continue;
    }
    if (!/^\d{4}$/.test(year)) {
      errors.push(`文献年份应为四位数字年份：${year || "（空）"}`);
      continue;
    }
    const fields = { author, title, container, year, type, view, method, relation, gap };
    const empty = Object.entries(fields).filter(([, v]) => !v).map(([k]) => k);
    if (empty.length) errors.push(`文献字段缺失：${empty.join("、")}（${title || "未题名"}）`);
    entries.push({
      id,
      author,
      title,
      container,
      year,
      type,
      view,
      method,
      relation,
      gap,
      refs: refsOf(line),
    });
  }
  return { entries, errors };
}

// ---------- proposal.md 解析 ----------

const PROPOSAL_SINGLE = [
  "title",
  "question",
  "significance",
  "litreview",
  "gap",
  "framework",
  "method",
  "outline",
  "timeline",
  "risk",
  "next",
];

export function parseProposal(text) {
  const out = {
    title: "",
    question: "",
    subq: [],
    significance: "",
    litreview: "",
    gap: "",
    framework: "",
    method: "",
    outline: "",
    timeline: "",
    risk: "",
    next: "",
  };
  const errors = [];

  for (const raw of (text ?? "").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const cmdMatch = /^\\([a-z]+)/.exec(line);
    if (!cmdMatch) continue;
    const cmd = cmdMatch[1];
    const args = argsOf(line);
    if (cmd === "subq") {
      out.subq.push(args[0] ?? "");
    } else if (PROPOSAL_SINGLE.includes(cmd)) {
      out[cmd] = args[0] ?? "";
    } else {
      errors.push(`未识别命令 \\${cmd}`);
    }
  }
  return { proposal: out, errors };
}

// ---------- 校验 ----------

export function validate({ topics, literature, proposal, ledger }) {
  const errors = [];
  const warnings = [];
  const { sources } = ledger;

  errors.push(...topics.errors);
  errors.push(...literature.errors);
  errors.push(...proposal.errors);
  errors.push(...ledger.errors);

  // 候选数量与编号连续
  const candidates = topics.candidates;
  if (candidates.length < CAND_MIN) {
    errors.push(`候选选题至少 ${CAND_MIN} 个，当前 ${candidates.length} 个`);
  }
  if (candidates.length > CAND_MAX) {
    errors.push(`候选选题至多 ${CAND_MAX} 个，当前 ${candidates.length} 个`);
  }
  const nums = candidates.map((c) => c.num);
  for (let i = 0; i < nums.length; i += 1) {
    if (nums[i] !== i + 1) {
      errors.push("候选编号 T 未从 1 连续排列");
      break;
    }
  }

  // 文献数量与字段
  const entries = literature.entries;
  if (entries.length < LIT_MIN) {
    errors.push(`文献至少 ${LIT_MIN} 条，当前 ${entries.length} 条`);
  }
  const litNums = entries.map((e) => Number(/^L(\d+)$/.exec(e.id)[1]));
  for (let i = 0; i < litNums.length; i += 1) {
    if (litNums[i] !== i + 1) {
      errors.push("文献编号 L 未从 1 连续排列");
      break;
    }
  }

  // 来源引用校验：文献矩阵 + 文献综述
  const referenced = new Map();
  const addRef = (id, where) => {
    if (!referenced.has(id)) referenced.set(id, []);
    referenced.get(id).push(where);
  };
  entries.forEach((entry) => {
    if (entry.refs.length === 0) errors.push(`${entry.id}（${entry.title}）未标注依据来源 [S#@…]`);
    for (const ref of entry.refs) addRef(ref.id, `文献 ${entry.id}`);
  });
  for (const ref of refsOf(proposal.proposal.litreview)) addRef(ref.id, "文献综述");

  for (const [id, where] of referenced) {
    const source = sources.get(id);
    if (!source) {
      errors.push(`正文引用的来源 ${id} 不在 sources.md 台账中（${where.join("、")}）`);
    } else if (source.status === "not_found") {
      errors.push(`来源 ${id} 状态为 not_found，不得在正文中作为依据使用（${where.join("、")}）`);
    } else if (source.status === "unverified") {
      warnings.push(`来源 ${id}（${source.title}）尚未核验，引用内容待查原文`);
    }
  }

  // 开题报告必填项
  const p = proposal.proposal;
  const required = [
    ["title", "题目"],
    ["question", "主研究问题"],
    ["significance", "研究意义"],
    ["litreview", "文献综述"],
    ["gap", "研究缺口"],
    ["framework", "研究框架"],
    ["method", "研究方法"],
    ["outline", "章节大纲"],
    ["timeline", "时间安排"],
    ["risk", "风险与应对"],
    ["next", "衔接写作说明"],
  ];
  for (const [key, label] of required) {
    if (!p[key]) errors.push(`proposal.md 的 \\${key}{}（${label}）不能为空`);
  }
  if (p.subq.length === 0) errors.push("proposal.md 至少需要一条 \\subq{} 子问题");
  for (const [i, q] of p.subq.entries()) {
    if (!q) errors.push(`第 ${i + 1} 条子问题为空`);
  }

  return { errors, warnings };
}

// ---------- 元信息（request.md 可选） ----------

export function parseRequest(text) {
  const meta = { direction: "", purpose: "", wordCount: "", deadline: "" };
  for (const raw of (text ?? "").split(/\r?\n/)) {
    const line = raw.trim();
    const m = /^(方向|用途|目标字数|截止日期)[：:]\s*(.+)$/.exec(line);
    if (!m) continue;
    const [, key, value] = m;
    if (key === "方向") meta.direction = value;
    else if (key === "用途") meta.purpose = value;
    else if (key === "目标字数") meta.wordCount = value;
    else if (key === "截止日期") meta.deadline = value;
  }
  return meta;
}

// ---------- 交付物渲染 ----------

function sourceLine(source) {
  const loc = source.locator ? `｜定位：${source.locator}` : "";
  return `- ${source.id}｜${source.kind}｜${source.title}${loc}｜核验状态：${source.status}`;
}

export function render({ proposal, literature, ledger, ranked, meta }) {
  const p = proposal;
  const sourceList = [...ledger.sources.values()];
  const unverified = sourceList.filter((s) => s.status === "unverified");
  const notFound = sourceList.filter((s) => s.status === "not_found");

  const md = [];
  md.push(`# ${p.title}`);
  md.push("");
  md.push(`> 方向：${meta.direction || "（未注明）"}｜用途：${meta.purpose || "（未注明）"}｜目标字数：${meta.wordCount || "（未注明）"}｜截止日期：${meta.deadline || "（未注明）"}`);
  md.push("");

  md.push("## 一、研究问题");
  md.push("");
  md.push(`**主问题：** ${p.question}`);
  md.push("");
  md.push("**子问题：**");
  for (const sub of p.subq) md.push(`- ${sub}`);
  md.push("");

  md.push("## 二、研究意义");
  md.push("");
  md.push(p.significance);
  md.push("");

  md.push("## 三、文献综述");
  md.push("");
  md.push(p.litreview);
  md.push("");
  md.push("### 文献矩阵");
  md.push("");
  literature.entries.forEach((entry) => {
    const refs = entry.refs.map((r) => `[${r.id}${r.locator ? `@${r.locator}` : ""}]`).join("");
    md.push(`**${entry.id}｜${entry.author}｜${entry.title}**（${entry.container}，${entry.year}，${entry.type}）${refs}`);
    md.push(`- 核心观点：${entry.view}`);
    md.push(`- 研究方法：${entry.method}`);
    md.push(`- 与本题关系：${entry.relation}`);
    md.push(`- 缺口：${entry.gap}`);
    md.push("");
  });

  md.push("## 四、研究缺口");
  md.push("");
  md.push(p.gap);
  md.push("");

  md.push("## 五、研究框架");
  md.push("");
  md.push(p.framework);
  md.push("");

  md.push("## 六、研究方法");
  md.push("");
  md.push(p.method);
  md.push("");

  md.push("## 七、章节大纲");
  md.push("");
  md.push(p.outline);
  md.push("");

  md.push("## 八、时间安排");
  md.push("");
  md.push(p.timeline);
  md.push("");

  md.push("## 九、风险与应对");
  md.push("");
  md.push(p.risk);
  md.push("");

  md.push("## 十、衔接写作（交付论文写作技能）");
  md.push("");
  md.push(p.next);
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
    meta,
    title: p.title,
    question: p.question,
    subq: p.subq,
    significance: p.significance,
    litreview: p.litreview,
    gap: p.gap,
    framework: p.framework,
    method: p.method,
    outline: p.outline,
    timeline: p.timeline,
    risk: p.risk,
    next: p.next,
    literature: literature.entries,
    topics: ranked ?? [],
    sources: sourceList.map((s) => ({ id: s.id, kind: s.kind, title: s.title, status: s.status })),
    unverified: unverified.map((s) => s.id),
    not_found: notFound.map((s) => s.id),
  };

  return { md: md.join("\n"), json };
}
