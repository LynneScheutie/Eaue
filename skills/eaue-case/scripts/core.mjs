// eaue-case 案例研习：解析、硬门槛校验与交付物渲染。
// 只用 node: 内置模块；不联网；不依赖当前工作目录；不生成时间戳。

const CARD_MIN = 4;

const SUBS = new Set(["满足", "不满足", "存疑"]);
const CONCLUSIONS = new Set(["成立", "不成立", "存疑", "已排除"]);
const MODES = new Set(["brief", "gutachten"]);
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

// 日期归一化：接受 YYYY-MM-DD 或 YYYY-MM，返回可比较的字符串。非法日期返回 null。
export function normalizeDate(value) {
  const v = (value ?? "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
  if (/^\d{4}-\d{2}$/.test(v)) return `${v}-00`;
  return null;
}

export function escapeCell(text) {
  return String(text ?? "").replace(/[\t\r\n]+/g, " ").trim();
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

// ---------- case.md 解析 ----------

const SECTION_HEADERS = new Set([
  "facts",
  "issues",
  "holding",
  "reasoning",
  "basis",
  "counter",
  "open",
]);

export function parseCase(text) {
  const out = {
    title: "",
    mode: "",
    meta: [],
    facts: [],
    issues: [],
    holding: "",
    reasoning: "",
    basis: { claims: [], subs: [], rejected: [] },
    counter: "",
    open: "",
    cards: [],
  };
  let section = null;

  const appendText = (sec, line) => {
    if (sec === "holding") out.holding = out.holding ? `${out.holding}\n${line}` : line;
    else if (sec === "reasoning") out.reasoning = out.reasoning ? `${out.reasoning}\n${line}` : line;
    else if (sec === "counter") out.counter = out.counter ? `${out.counter}\n${line}` : line;
    else if (sec === "open") out.open = out.open ? `${out.open}\n${line}` : line;
  };

  for (const raw of (text ?? "").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const cmdMatch = /^\\([a-z]+)/.exec(line);
    if (!cmdMatch) {
      if (section) appendText(section, line);
      continue;
    }
    const cmd = cmdMatch[1];
    if (SECTION_HEADERS.has(cmd)) {
      section = cmd;
      continue;
    }

    const args = argsOf(line);
    switch (cmd) {
      case "title":
        out.title = args[0] ?? "";
        break;
      case "mode":
        out.mode = args[0] ?? "";
        break;
      case "meta":
        out.meta = args;
        break;
      case "event": {
        const [time, content] = args;
        out.facts.push({ time: time ?? "", content: content ?? "", refs: refsOf(line) });
        break;
      }
      case "issue": {
        const [id, issueText] = args;
        out.issues.push({ id: id ?? "", text: issueText ?? "" });
        break;
      }
      case "claim": {
        const [id, basis, conclusion] = args;
        out.basis.claims.push({ id: id ?? "", basis: basis ?? "", conclusion: conclusion ?? "" });
        break;
      }
      case "sub": {
        const [cid, element, subsumption, status] = args;
        out.basis.subs.push({
          cid: cid ?? "",
          element: element ?? "",
          subsumption: subsumption ?? "",
          status: status ?? "",
          refs: refsOf(line),
        });
        break;
      }
      case "rejected": {
        const [reason] = args;
        const lastClaim = out.basis.claims[out.basis.claims.length - 1];
        out.basis.rejected.push({ claim: lastClaim ? lastClaim.id : "", reason: reason ?? "" });
        break;
      }
      case "card": {
        const [q, a] = args;
        out.cards.push({ q: q ?? "", a: a ?? "" });
        break;
      }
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

  if (!parsed.title) errors.push("缺少 \\title{} 标题");
  if (!MODES.has(parsed.mode)) errors.push(`\\mode{} 必须为 brief 或 gutachten，当前为：${parsed.mode || "（空）"}`);

  if (parsed.meta.length !== 4 || parsed.meta.some((f) => !f)) {
    errors.push("\\meta{案号}{法院}{审级}{裁判日期} 四项均不能为空");
  }

  if (parsed.facts.length === 0) errors.push("\\facts{} 下至少需要一条 \\event{}");
  for (const ev of parsed.facts) {
    if (!ev.time || !ev.content) errors.push("\\event{时间}{事件} 两项均不能为空");
    if (ev.time && normalizeDate(ev.time) === null) {
      errors.push(`事件时间格式应为 YYYY-MM-DD 或 YYYY-MM：${ev.time}`);
    }
  }

  // 时间轴非降序
  const stamps = parsed.facts.map((ev) => normalizeDate(ev.time));
  for (let i = 1; i < stamps.length; i += 1) {
    if (stamps[i] !== null && stamps[i - 1] !== null && stamps[i] < stamps[i - 1]) {
      errors.push(`时间轴日期非降序：${parsed.facts[i - 1].time} 早于/晚于 ${parsed.facts[i].time}`);
    }
  }

  if (parsed.issues.length === 0) errors.push("\\issues{} 下至少需要一条 \\issue{}");
  const issueCheck = continuousIds(parsed.issues.map((i) => i.id), "I");
  if (!issueCheck.ok) errors.push(`争点编号：${issueCheck.reason}`);
  for (const issue of parsed.issues) {
    if (!issue.text) errors.push(`争点 ${issue.id} 表述为空`);
  }

  if (parsed.mode === "brief" && !parsed.holding) {
    errors.push("brief 模式下 \\holding{}（裁判要旨）必填");
  }
  if (!parsed.reasoning) errors.push("\\reasoning{}（理由链）不能为空");

  // 请求权/罪名检索
  const claims = parsed.basis.claims;
  if (parsed.mode === "gutachten") {
    if (claims.length === 0) errors.push("gutachten 模式下 \\basis{} 至少需要一个 \\claim{}");
  }
  const claimCheck = continuousIds(claims.map((c) => c.id), "C");
  if (!claimCheck.ok) errors.push(`请求权编号：${claimCheck.reason}`);
  for (const claim of claims) {
    if (!claim.basis) errors.push(`${claim.id} 请求权/罪名表述为空`);
    if (!CONCLUSIONS.has(claim.conclusion)) {
      errors.push(`${claim.id} 结论必须为 成立 / 不成立 / 存疑 / 已排除，当前为：${claim.conclusion || "（空）"}`);
    }
  }
  const claimIds = new Set(claims.map((c) => c.id));
  const subsByClaim = new Map(claims.map((c) => [c.id, []]));
  for (const sub of parsed.basis.subs) {
    if (!claimIds.has(sub.cid)) {
      errors.push(`\\sub 引用的请求权 ${sub.cid} 不存在`);
    } else {
      subsByClaim.get(sub.cid).push(sub);
    }
    if (!SUBS.has(sub.status)) {
      errors.push(`${sub.cid} 构成要件结论必须为 满足 / 不满足 / 存疑，当前为：${sub.status || "（空）"}`);
    }
    if (!sub.element || !sub.subsumption) errors.push(`${sub.cid} 构成要件与事实涵摄不能为空`);
  }
  for (const claim of claims) {
    if ((subsByClaim.get(claim.id) ?? []).length === 0) {
      errors.push(`${claim.id} 至少需要一个 \\sub{} 逐项涵摄`);
    }
  }
  const rejectedByClaim = new Map(parsed.basis.rejected.map((r) => [r.claim, r]));
  for (const claim of claims) {
    if (claim.conclusion === "已排除" && !rejectedByClaim.has(claim.id)) {
      errors.push(`${claim.id} 标记为已排除，必须写 \\rejected{排除原因}`);
    }
  }
  for (const rej of parsed.basis.rejected) {
    if (!rej.reason) errors.push(`${rej.claim} 排除原因为空`);
  }

  // 争点回应覆盖：holding / reasoning / basis 全文中须出现争点编号
  const pool = [
    parsed.holding,
    parsed.reasoning,
    claims.map((c) => `${c.id} ${c.basis} ${c.conclusion}`).join("\n"),
    parsed.basis.subs.map((s) => `${s.cid} ${s.element} ${s.subsumption}`).join("\n"),
    parsed.basis.rejected.map((r) => `${r.claim} ${r.reason}`).join("\n"),
  ].join("\n");
  for (const issue of parsed.issues) {
    if (!pool.includes(issue.id)) {
      errors.push(`争点 ${issue.id} 未在裁判要旨、理由链或请求权分析中得到回应`);
    }
  }

  // 来源引用校验
  const referenced = new Set();
  const collectRefs = (text) => {
    for (const ref of refsOf(text)) referenced.add(ref.id);
  };
  collectRefs(parsed.holding);
  collectRefs(parsed.reasoning);
  for (const ev of parsed.facts) for (const ref of ev.refs) referenced.add(ref.id);
  for (const sub of parsed.basis.subs) for (const ref of sub.refs) referenced.add(ref.id);
  for (const rej of parsed.basis.rejected) collectRefs(rej.reason);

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

  // 卡片
  if (parsed.cards.length < CARD_MIN) {
    errors.push(`卡片至少 ${CARD_MIN} 张，当前 ${parsed.cards.length} 张`);
  }
  parsed.cards.forEach((card, i) => {
    if (!card.q || !card.a) errors.push(`第 ${i + 1} 张卡片的问题或答案为空`);
  });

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

  const modeLabel = parsed.mode === "gutachten" ? "鉴定式 Gutachten" : "案例速览 Brief";
  const meta = parsed.meta;

  const md = [];
  md.push(`# ${parsed.title}`);
  md.push("");
  md.push(`> 模式：${modeLabel}｜用途：综合研习`);
  md.push(`> 案号：${meta[0] ?? ""}｜法院：${meta[1] ?? ""}｜审级：${meta[2] ?? ""}｜裁判日期：${meta[3] ?? ""}`);
  md.push("");

  md.push("## 一、案情速览");
  md.push("");
  for (const ev of parsed.facts) {
    md.push(`- ${ev.time}：${ev.content}`);
  }
  md.push("");

  md.push("## 二、争点");
  md.push("");
  for (const issue of parsed.issues) {
    md.push(`- ${issue.id}：${issue.text}`);
  }
  md.push("");

  md.push("## 三、裁判逻辑");
  md.push("");
  md.push("### 裁判要旨");
  md.push("");
  md.push(parsed.holding || "（速览模式以外的模式可在此归纳裁判要旨）");
  md.push("");
  md.push("### 理由链");
  md.push("");
  md.push(parsed.reasoning);
  md.push("");

  if (parsed.mode === "gutachten") {
    md.push("## 四、鉴定式涵摄（Gutachten）");
    md.push("");
    md.push("### 请求权/罪名检索");
    md.push("");
    for (const claim of parsed.basis.claims) {
      md.push(`- ${claim.id}：${claim.basis}——结论：${claim.conclusion}`);
    }
    md.push("");
    md.push("### 逐项涵摄");
    md.push("");
    for (const claim of parsed.basis.claims) {
      md.push(`#### ${claim.id}｜${claim.basis}（${claim.conclusion}）`);
      md.push("");
      const subs = parsed.basis.subs.filter((s) => s.cid === claim.id);
      for (const sub of subs) {
        md.push(`- 构成要件：${sub.element}`);
        md.push(`  - 涵摄：${sub.subsumption}（${sub.status}）`);
      }
      const rej = parsed.basis.rejected.find((r) => r.claim === claim.id);
      if (rej) md.push(`- 排除理由：${rej.reason}`);
      md.push("");
    }
  }

  md.push("## 五、反方意见与疑点");
  md.push("");
  md.push("### 反方/不同意见");
  md.push("");
  md.push(parsed.counter || "（无）");
  md.push("");
  md.push("### 疑点");
  md.push("");
  md.push(parsed.open || "（无）");
  md.push("");

  md.push("## 六、卡片清单");
  md.push("");
  md.push(`共 ${parsed.cards.length} 张卡片（Anki 兼容 TSV 见 卡片.tsv）：`);
  md.push("");
  parsed.cards.forEach((card, i) => {
    md.push(`${i + 1}. 问：${card.q}`);
    md.push(`   答：${card.a}`);
  });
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

  // TSV（Anki 兼容）
  const tags = `eaue-case ${escapeCell(parsed.title)}`.trim();
  const tsvRows = [
    "#separator:tab",
    "#html:false",
    "#columns:Front\tBack\tTags",
    ...parsed.cards.map((card) =>
      [escapeCell(card.q), escapeCell(card.a), tags].join("\t"),
    ),
  ];

  const json = {
    title: parsed.title,
    mode: parsed.mode,
    meta: parsed.meta,
    facts: parsed.facts,
    issues: parsed.issues,
    holding: parsed.holding,
    reasoning: parsed.reasoning,
    basis: parsed.basis,
    counter: parsed.counter,
    open: parsed.open,
    cards: parsed.cards,
    sources: sourceList.map((s) => ({ id: s.id, kind: s.kind, title: s.title, status: s.status })),
    unverified: unverified.map((s) => s.id),
    not_found: notFound.map((s) => s.id),
  };

  return { md: md.join("\n"), tsv: tsvRows.join("\n") + "\n", json };
}
