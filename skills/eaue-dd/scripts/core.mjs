// eaue-dd 尽职调查清单与审查：解析、硬门槛校验与交付物渲染。
// 只用 node: 内置模块；不联网；不依赖当前工作目录；不生成时间戳。

export const DEALS = new Set(["股权投资", "并购", "常年法律顾问", "合作开发", "其他"]);
export const STANCES = new Set(["买方", "卖方", "投资方", "中立"]);
export const CATEGORIES = new Set([
  "主体资格",
  "股权结构",
  "资产与知识产权",
  "重大合同",
  "劳动人事",
  "财务税务",
  "诉讼合规",
  "其他",
]);
export const PRIORITIES = new Set(["高", "中", "低"]);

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
const REF_RE = /\[S(\d+)@([^\]]*)\]/g;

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

// ---------- 隐私与敏感信息 ----------

const PRIVACY_RULES = [
  {
    label: "完整 18 位身份证号",
    re: /(?:^|[^\d])(\d{17}[\dXx])(?=[^\d]|$)/g,
  },
  {
    label: "完整 11 位手机号",
    re: /(?:^|[^\d])(1[3-9]\d{9})(?=[^\d]|$)/g,
  },
  {
    label: "16–19 位连续数字的银行卡号",
    re: /(?:^|[^\d])(\d{16,19})(?=[^\d]|$)/g,
  },
];

export function scanPrivacy(text) {
  const hits = [];
  const spans = [];
  for (const rule of PRIVACY_RULES) {
    rule.re.lastIndex = 0;
    let m;
    while ((m = rule.re.exec(text)) !== null) {
      const start = m.index + (m[0].length - m[1].length);
      const end = start + m[1].length;
      const covered = spans.some(([s, e]) => start >= s && end <= e);
      if (!covered) {
        hits.push({ label: rule.label, value: m[1] });
        spans.push([start, end]);
      }
    }
  }
  return hits;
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

// ---------- dd.md 解析 ----------

export function parseDd(text) {
  const out = {
    target: "",
    deal: "",
    stance: "",
    scope: "",
    items: [],
    flags: [],
    gaps: [],
    note: "",
    unknown: [],
  };

  for (const raw of (text ?? "").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const cmdMatch = /^\\([a-z]+)/.exec(line);
    if (!cmdMatch) continue;
    const cmd = cmdMatch[1];
    const args = argsOf(line);
    const refs = refsOf(line);

    switch (cmd) {
      case "target":
        out.target = args[0] ?? "";
        break;
      case "deal":
        out.deal = args[0] ?? "";
        break;
      case "stance":
        out.stance = args[0] ?? "";
        break;
      case "scope":
        out.scope = args[0] ?? "";
        break;
      case "item":
        out.items.push({
          id: args[0] ?? "",
          category: args[1] ?? "",
          matter: args[2] ?? "",
          review: args[3] ?? "",
          materials: args[4] ?? "",
          priority: args[5] ?? "",
          refs,
        });
        break;
      case "flag":
        out.flags.push({
          id: args[0] ?? "",
          risk: args[1] ?? "",
          basis: args[2] ?? "",
          advice: args[3] ?? "",
          refs,
        });
        break;
      case "gap":
        out.gaps.push({
          id: args[0] ?? "",
          gap: args[1] ?? "",
          remedy: args[2] ?? "",
          refs,
        });
        break;
      case "note":
        out.note = args[0] ?? "";
        break;
      default:
        out.unknown.push(`未识别命令 \\${cmd}`);
    }
  }

  if (!out.stance) out.stance = "中立";
  return out;
}

// ---------- 编号连续性 ----------

export function continuousIds(ids, prefix) {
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

  if (parsed.unknown.length) errors.push(...parsed.unknown);

  if (!parsed.target) errors.push("缺少 \\target{} 目标公司名称");
  if (!DEALS.has(parsed.deal)) {
    errors.push(`交易类型 ${parsed.deal || "（空）"} 非法：只能是 股权投资/并购/常年法律顾问/合作开发/其他`);
  }
  if (!STANCES.has(parsed.stance)) {
    errors.push(`委托方立场 ${parsed.stance || "（空）"} 非法：只能是 买方/卖方/投资方/中立`);
  }
  if (!parsed.scope) errors.push("缺少 \\scope{} 尽调范围与假设");
  if (!parsed.note) errors.push("缺少 \\note{} 局限与声明");

  // 资料清单编号与字段
  if (parsed.items.length === 0) errors.push("至少需要一条 \\item{D1}{…} 资料清单");
  const itemCheck = continuousIds(parsed.items.map((i) => i.id), "D");
  if (!itemCheck.ok) errors.push(`资料清单编号：${itemCheck.reason}`);

  const categorySet = new Set();
  for (const item of parsed.items) {
    if (!CATEGORIES.has(item.category)) {
      errors.push(`${item.id} 类别非法：${item.category || "（空）"}；可选：${[...CATEGORIES].join("/")}`);
    } else {
      categorySet.add(item.category);
    }
    if (!item.matter) errors.push(`${item.id} 事项为空`);
    if (!item.review) errors.push(`${item.id} 审查要点为空`);
    if (!item.materials) errors.push(`${item.id} 所需材料为空`);
    if (!PRIORITIES.has(item.priority)) {
      errors.push(`${item.id} 优先级非法：${item.priority || "（空）"}；可选：高/中/低`);
    }
  }
  if (parsed.items.length > 0 && categorySet.size < 5) {
    errors.push(`资料清单至少覆盖 5 个不同类别，当前仅覆盖 ${categorySet.size} 个：${[...categorySet].join("、") || "（无）"}`);
  }

  // 红旗
  const flagCheck = continuousIds(parsed.flags.map((f) => f.id), "F");
  if (!flagCheck.ok) errors.push(`红旗编号：${flagCheck.reason}`);
  if (parsed.flags.length === 0) errors.push("至少需要一条 \\flag{F1}{…} 已知红旗");
  for (const flag of parsed.flags) {
    if (!flag.risk) errors.push(`${flag.id} 红旗或风险描述为空`);
    if (!flag.advice) errors.push(`${flag.id} 处置建议为空`);
    const hasRef = flag.refs.length > 0;
    if (!hasRef && !flag.basis.includes("待核验")) {
      errors.push(`${flag.id} 依据既无 [S#@] 标记也未写明「待核验」`);
    }
  }

  // 缺口
  const gapCheck = continuousIds(parsed.gaps.map((g) => g.id), "G");
  if (!gapCheck.ok) errors.push(`缺口编号：${gapCheck.reason}`);
  if (parsed.gaps.length === 0) errors.push("至少需要一条 \\gap{G1}{…} 资料缺口");
  for (const gap of parsed.gaps) {
    if (!gap.gap) errors.push(`${gap.id} 资料缺口为空`);
    if (!gap.remedy) errors.push(`${gap.id} 追问对象或补救措施为空`);
  }

  // 台账引用校验
  const referenced = new Map();
  const collectRefs = (list) => {
    for (const item of list) for (const ref of item.refs ?? []) referenced.set(ref.id, ref);
  };
  collectRefs(parsed.items);
  collectRefs(parsed.flags);
  collectRefs(parsed.gaps);

  for (const ref of referenced.values()) {
    if (!ref.locator) {
      errors.push(`依据标记 [${ref.id}@…] 定位为空`);
      continue;
    }
    const source = sources.get(ref.id);
    if (!source) {
      errors.push(`正文引用的来源 ${ref.id} 不在 sources.md 台账中`);
    } else if (source.status === "not_found") {
      errors.push(`来源 ${ref.id} 状态为 not_found，不得在正文中作为依据使用`);
    } else if (source.status === "unverified") {
      warnings.push(`来源 ${ref.id}（${source.title}）尚未核验，引用内容待查原文`);
    }
  }

  return { errors, warnings };
}

// ---------- CSV 转义（RFC 4180） ----------

export function csvCell(text) {
  const s = String(text ?? "");
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

// ---------- 交付物渲染 ----------

export function render(parsed, ledger) {
  const { sources } = ledger;
  const sourceList = [...sources.values()];
  const unverified = sourceList.filter((s) => s.status === "unverified");
  const notFound = sourceList.filter((s) => s.status === "not_found");

  const categoryOrder = [];
  for (const item of parsed.items) {
    if (!categoryOrder.includes(item.category)) categoryOrder.push(item.category);
  }

  const md = [];
  md.push(`# ${parsed.target}｜尽职调查清单`);
  md.push("");
  md.push(`> 交易类型：${parsed.deal}｜委托方立场：${parsed.stance}｜资料清单 ${parsed.items.length} 项｜红旗 ${parsed.flags.length} 条｜缺口 ${parsed.gaps.length} 条`);
  md.push("");

  md.push("## 一、交易概览");
  md.push("");
  md.push(`- 目标公司：${parsed.target}`);
  md.push(`- 交易类型：${parsed.deal}`);
  md.push(`- 委托方立场：${parsed.stance}`);
  md.push(`- 尽调范围与假设：${parsed.scope}`);
  md.push("");

  md.push("## 二、按类别分组的资料清单");
  md.push("");
  for (const category of categoryOrder) {
    const items = parsed.items.filter((i) => i.category === category);
    md.push(`### ${category}（${items.length} 项）`);
    md.push("");
    md.push("| 编号 | 事项 | 审查要点 | 所需材料 | 优先级 |");
    md.push("|---|---|---|---|---|");
    for (const item of items) {
      md.push(`| ${item.id} | ${item.matter} | ${item.review} | ${item.materials} | ${item.priority} |`);
    }
    md.push("");
  }

  md.push("## 三、已知红旗");
  md.push("");
  if (parsed.flags.length === 0) {
    md.push("- 未登记已知红旗。");
  } else {
    md.push("| 编号 | 红旗或风险 | 依据 | 建议 |");
    md.push("|---|---|---|---|");
    for (const flag of parsed.flags) {
      md.push(`| ${flag.id} | ${flag.risk} | ${flag.basis} | ${flag.advice} |`);
    }
  }
  md.push("");

  md.push("## 四、资料缺口与追问清单");
  md.push("");
  if (parsed.gaps.length === 0) {
    md.push("- 未登记资料缺口。");
  } else {
    md.push("| 编号 | 资料缺口 | 追问对象或补救 |");
    md.push("|---|---|---|");
    for (const gap of parsed.gaps) {
      md.push(`| ${gap.id} | ${gap.gap} | ${gap.remedy} |`);
    }
  }
  md.push("");

  md.push("## 五、工作说明与局限");
  md.push("");
  md.push(parsed.note);
  md.push("");

  md.push("## 来源与核验状态");
  md.push("");
  if (sourceList.length === 0) {
    md.push("- 台账未登记来源。");
  }
  for (const source of sourceList) {
    const loc = source.locator ? `｜定位：${source.locator}` : "";
    md.push(`- ${source.id}｜${source.kind}｜${source.title}${loc}｜核验状态：${source.status}`);
  }
  if (unverified.length) {
    md.push("");
    md.push(`未核验来源 ${unverified.length} 条：${unverified.map((s) => s.id).join("、")}；引用内容须回到官方原文复核后再使用。`);
  }
  if (notFound.length) {
    md.push("");
    md.push(`未找到原文的来源 ${notFound.length} 条：${notFound.map((s) => s.id).join("、")}；未作为依据引用。`);
  }
  md.push("");

  // CSV：类别,编号,事项,审查要点,所需材料,优先级
  const csvRows = [["类别", "编号", "事项", "审查要点", "所需材料", "优先级"]];
  for (const item of parsed.items) {
    csvRows.push([item.category, item.id, item.matter, item.review, item.materials, item.priority]);
  }
  const csv = csvRows.map((row) => row.map(csvCell).join(",")).join("\n") + "\n";

  const json = {
    target: parsed.target,
    deal: parsed.deal,
    stance: parsed.stance,
    scope: parsed.scope,
    items: parsed.items,
    flags: parsed.flags,
    gaps: parsed.gaps,
    note: parsed.note,
    sources: sourceList.map((s) => ({ id: s.id, kind: s.kind, title: s.title, status: s.status })),
    unverified: unverified.map((s) => s.id),
    not_found: notFound.map((s) => s.id),
  };

  return { md: md.join("\n"), csv, json };
}
