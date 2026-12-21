// eaue-draft 法律文书写作实训：解析、硬门槛校验与交付物渲染。
// 只用 node: 内置模块；不联网；不依赖当前工作目录；不生成时间戳。

const DOCTYPES = new Set(["起诉状", "答辩状", "代理词", "上诉状", "律师函", "法律意见书"]);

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
const PLACEHOLDER_RE = /【|】|TODO|×××|xxx|\?\?\?/i;

const SECTION_HEADERS = new Set([
  "claims",
  "facts",
  "reasons",
  "evidence",
  "basis",
  "demand",
  "opinion",
  "risk",
  "note",
]);

const DOCTYPE_TITLE = {
  起诉状: "民事起诉状",
  答辩状: "民事答辩状",
  代理词: "代理词",
  上诉状: "民事上诉状",
  律师函: "律师函",
  法律意见书: "法律意见书",
};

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

// 提取关联主张编号，如「关联 C1,C2」→ ["C1", "C2"]。
function assocOf(text) {
  const ids = [];
  const re = /C(\d+)/g;
  let m;
  while ((m = re.exec(text ?? "")) !== null) ids.push(`C${m[1]}`);
  return ids;
}

// 提取文本中引用的 F / E 编号。
function crossRefs(text) {
  const out = { facts: [], evs: [] };
  const re = /([FE])(\d+)/g;
  let m;
  while ((m = re.exec(text ?? "")) !== null) {
    const id = `${m[1]}${m[2]}`;
    if (m[1] === "F") out.facts.push(id);
    else out.evs.push(id);
  }
  return out;
}

// 校验 YYYY-MM-DD 为真实日历日期；非法返回 null。
export function normalizeDate(value) {
  const v = (value ?? "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const [y, mo, d] = v.split("-").map(Number);
  if (mo < 1 || mo > 12) return null;
  const daysInMonth = [31, (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (d < 1 || d > daysInMonth[mo - 1]) return null;
  return v;
}

export function hasPlaceholder(text) {
  PLACEHOLDER_RE.lastIndex = 0;
  return PLACEHOLDER_RE.test(text ?? "");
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

// ---------- draft.md 解析 ----------

export function parseDraft(text) {
  const out = {
    doctype: "",
    court: "",
    parties: [],
    claims: [],
    facts: [],
    reasons: [],
    evs: [],
    basis: "",
    demand: "",
    opinion: "",
    risk: "",
    date: "",
    signer: "",
    note: "",
  };
  let section = null;

  const appendText = (sec, line) => {
    if (sec === "basis") out.basis = out.basis ? `${out.basis}\n${line}` : line;
    else if (sec === "demand") out.demand = out.demand ? `${out.demand}\n${line}` : line;
    else if (sec === "opinion") out.opinion = out.opinion ? `${out.opinion}\n${line}` : line;
    else if (sec === "risk") out.risk = out.risk ? `${out.risk}\n${line}` : line;
    else if (sec === "note") out.note = out.note ? `${out.note}\n${line}` : line;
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
      case "doctype":
        out.doctype = args[0] ?? "";
        break;
      case "court":
        out.court = args[0] ?? "";
        break;
      case "parties":
        out.parties.push({ role: args[0] ?? "", info: args[1] ?? "" });
        break;
      case "claim":
        out.claims.push({ id: `C${args[0] ?? ""}`, text: args[1] ?? "" });
        break;
      case "fact":
        out.facts.push({
          id: args[0] ?? "",
          text: args[1] ?? "",
          assoc: assocOf(args[2] ?? ""),
          refs: refsOf(line),
        });
        break;
      case "reason":
        out.reasons.push({
          id: args[0] ?? "",
          text: args[1] ?? "",
          assoc: assocOf(args[2] ?? ""),
          refs: refsOf(line),
        });
        break;
      case "ev":
        out.evs.push({
          id: args[0] ?? "",
          name: args[1] ?? "",
          purpose: args[2] ?? "",
          assoc: assocOf(args[3] ?? ""),
        });
        break;
      case "date":
        out.date = args[0] ?? "";
        break;
      case "signer":
        out.signer = args[0] ?? "";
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

  if (!DOCTYPES.has(parsed.doctype)) {
    errors.push(`\\doctype{} 必须为：${[...DOCTYPES].join(" / ")}，当前为：${parsed.doctype || "（空）"}`);
  }
  if (!parsed.court) errors.push("缺少 \\court{} 受理法院/机关");
  if (parsed.parties.length === 0) errors.push("\\parties{} 至少需要一条当事人信息");
  for (const p of parsed.parties) {
    if (!p.role || !p.info) errors.push("\\parties{角色}{基本信息} 两项均不能为空");
  }

  if (parsed.claims.length === 0) errors.push("\\claims{} 下至少需要一条 \\claim{}");
  const claimCheck = continuousIds(parsed.claims.map((c) => c.id), "C");
  if (!claimCheck.ok) errors.push(`请求编号：${claimCheck.reason}`);
  for (const claim of parsed.claims) {
    if (!claim.text) errors.push(`${claim.id} 请求内容为空`);
  }
  const claimIds = new Set(parsed.claims.map((c) => c.id));

  if (parsed.facts.length === 0) errors.push("\\facts{} 下至少需要一条 \\fact{}");
  const factCheck = continuousIds(parsed.facts.map((f) => f.id), "F");
  if (!factCheck.ok) errors.push(`事实编号：${factCheck.reason}`);
  for (const fact of parsed.facts) {
    if (!fact.text) errors.push(`${fact.id} 事实内容为空`);
    for (const cid of fact.assoc) {
      if (!claimIds.has(cid)) errors.push(`${fact.id} 关联的主张 ${cid} 不存在`);
    }
  }

  if (parsed.reasons.length === 0) errors.push("\\reasons{} 下至少需要一条 \\reason{}");
  const reasonCheck = continuousIds(parsed.reasons.map((r) => r.id), "R");
  if (!reasonCheck.ok) errors.push(`理由编号：${reasonCheck.reason}`);
  for (const reason of parsed.reasons) {
    if (!reason.text) errors.push(`${reason.id} 法律理由为空`);
    for (const cid of reason.assoc) {
      if (!claimIds.has(cid)) errors.push(`${reason.id} 关联的主张 ${cid} 不存在`);
    }
    const hasRef = reason.refs.length > 0;
    const hasFallback = reason.text.includes("待核验");
    if (!hasRef && !hasFallback) {
      errors.push(`${reason.id} 至少需要一个 [S#@] 依据标记，或写明「待核验」`);
    }
  }

  const factIds = new Set(parsed.facts.map((f) => f.id));
  const evIds = new Set(parsed.evs.map((e) => e.id));
  const evCheck = continuousIds(parsed.evs.map((e) => e.id), "E");
  if (!evCheck.ok) errors.push(`证据编号：${evCheck.reason}`);
  for (const ev of parsed.evs) {
    if (!ev.name || !ev.purpose) errors.push(`${ev.id} 证据名称与证明目的不能为空`);
    for (const cid of ev.assoc) {
      if (!claimIds.has(cid)) errors.push(`${ev.id} 关联的主张 ${cid} 不存在`);
    }
  }

  // 主张支撑：每个 claim 至少被一条 reason 或 fact 关联。
  const supported = new Set();
  for (const reason of parsed.reasons) for (const cid of reason.assoc) supported.add(cid);
  for (const fact of parsed.facts) for (const cid of fact.assoc) supported.add(cid);
  for (const claim of parsed.claims) {
    if (!supported.has(claim.id)) {
      errors.push(`主张 ${claim.id} 未被任何 \\reason{} 或 \\fact{} 支撑`);
    }
  }

  // 交叉引用的 F / E 编号必须存在。
  for (const fact of parsed.facts) {
    const refs = crossRefs(fact.text);
    for (const fid of refs.facts) if (!factIds.has(fid)) errors.push(`${fact.id} 引用的事实编号 ${fid} 不存在`);
    for (const eid of refs.evs) if (!evIds.has(eid)) errors.push(`${fact.id} 引用的证据编号 ${eid} 不存在`);
  }
  for (const reason of parsed.reasons) {
    const refs = crossRefs(reason.text);
    for (const fid of refs.facts) if (!factIds.has(fid)) errors.push(`${reason.id} 引用的事实编号 ${fid} 不存在`);
    for (const eid of refs.evs) if (!evIds.has(eid)) errors.push(`${reason.id} 引用的证据编号 ${eid} 不存在`);
  }
  for (const ev of parsed.evs) {
    const refs = crossRefs(`${ev.name} ${ev.purpose}`);
    for (const fid of refs.facts) if (!factIds.has(fid)) errors.push(`${ev.id} 引用的事实编号 ${fid} 不存在`);
    for (const eid of refs.evs) if (!evIds.has(eid)) errors.push(`${ev.id} 引用的证据编号 ${eid} 不存在`);
  }

  // 日期与落款。
  if (normalizeDate(parsed.date) === null) {
    errors.push(`\\date{} 日期应为合法 YYYY-MM-DD：${parsed.date || "（空）"}`);
  }
  if (!parsed.signer) errors.push("缺少 \\signer{} 签名人/落款");

  // 占位符检测（整篇工作件）。
  const whole = [
    parsed.doctype,
    parsed.court,
    ...parsed.parties.map((p) => `${p.role} ${p.info}`),
    ...parsed.claims.map((c) => c.text),
    ...parsed.facts.map((f) => f.text),
    ...parsed.reasons.map((r) => r.text),
    ...parsed.evs.map((e) => `${e.name} ${e.purpose}`),
    parsed.basis,
    parsed.demand,
    parsed.opinion,
    parsed.risk,
    parsed.note,
  ].join("\n");
  if (hasPlaceholder(whole)) {
    errors.push("正文残留未填占位（【 】、TODO、×××、xxx、???）；匿名化请写成「某」字");
  }

  // 来源引用校验。
  const referenced = new Set();
  const collectRefs = (text) => {
    for (const ref of refsOf(text)) referenced.add(ref.id);
  };
  collectRefs(parsed.basis);
  collectRefs(parsed.demand);
  collectRefs(parsed.opinion);
  for (const fact of parsed.facts) for (const ref of fact.refs) referenced.add(ref.id);
  for (const reason of parsed.reasons) for (const ref of reason.refs) referenced.add(ref.id);

  for (const id of referenced) {
    const source = sources.get(id);
    if (!source) {
      errors.push(`正文引用的来源 ${id} 不在 sources.md 台账中`);
    } else if (!source.locator) {
      errors.push(`来源 ${id} 定位（locator）为空`);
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
  md.push(`# ${DOCTYPE_TITLE[parsed.doctype] ?? parsed.doctype}`);
  md.push("");
  md.push("> 本件为学习练习用途，当事人、法院与金额均已匿名化，不对应任何真实在审案件。");
  if (parsed.note) md.push(`> 说明：${parsed.note}`);
  md.push("");

  md.push("## 当事人");
  md.push("");
  for (const p of parsed.parties) {
    md.push(`- ${p.role}：${p.info}`);
  }
  md.push("");

  md.push("## 诉讼请求");
  md.push("");
  parsed.claims.forEach((claim, i) => {
    md.push(`${i + 1}. ${claim.text}`);
  });
  md.push("");

  md.push("## 事实");
  md.push("");
  for (const fact of parsed.facts) {
    md.push(`- ${fact.id}：${fact.text}`);
  }
  md.push("");

  md.push("## 理由");
  md.push("");
  for (const reason of parsed.reasons) {
    md.push(`- ${reason.id}：${reason.text}`);
  }
  md.push("");

  md.push("## 证据清单");
  md.push("");
  if (parsed.evs.length === 0) {
    md.push("（无）");
  } else {
    md.push("| 编号 | 证据名称 | 证明目的 |");
    md.push("|---|---|---|");
    for (const ev of parsed.evs) {
      md.push(`| ${ev.id} | ${ev.name} | ${ev.purpose} |`);
    }
  }
  md.push("");

  const basisText = (parsed.basis || parsed.demand || parsed.opinion || "（无）").replace(/^法律依据：/, "");
  const basisLabel = parsed.demand ? "催告与要求" : parsed.opinion ? "法律意见" : "法律依据";
  md.push(`## ${basisLabel}`);
  md.push("");
  md.push(basisText);
  md.push("");

  md.push("## 风险提示");
  md.push("");
  md.push(parsed.risk || "（无）");
  md.push("");

  md.push(`此致`);
  md.push(`\n${parsed.court}`);
  md.push("");
  md.push(`具状人/落款：${parsed.signer}`);
  md.push(`日期：${parsed.date}`);
  md.push("");

  // 事实-理由-证据对照表。
  md.push("## 事实-理由-证据对照表");
  md.push("");
  md.push("| 主张 | 事实依据 | 法律理由 | 证据 |");
  md.push("|---|---|---|---|");
  for (const claim of parsed.claims) {
    const facts = parsed.facts.filter((f) => f.assoc.includes(claim.id)).map((f) => f.id);
    const reasons = parsed.reasons.filter((r) => r.assoc.includes(claim.id)).map((r) => r.id);
    const evIds = new Set();
    for (const ev of parsed.evs.filter((e) => e.assoc.includes(claim.id))) evIds.add(ev.id);
    for (const f of parsed.facts.filter((f) => f.assoc.includes(claim.id))) {
      for (const e of crossRefs(f.text).evs) evIds.add(e);
    }
    for (const r of parsed.reasons.filter((r) => r.assoc.includes(claim.id))) {
      for (const e of crossRefs(r.text).evs) evIds.add(e);
    }
    md.push(`| ${claim.id} ${claim.text} | ${facts.join("、") || "—"} | ${reasons.join("、") || "—"} | ${[...evIds].join("、") || "—"} |`);
  }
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
    doctype: parsed.doctype,
    court: parsed.court,
    parties: parsed.parties,
    claims: parsed.claims,
    facts: parsed.facts,
    reasons: parsed.reasons,
    evs: parsed.evs,
    basis: parsed.basis,
    demand: parsed.demand,
    opinion: parsed.opinion,
    risk: parsed.risk,
    date: parsed.date,
    signer: parsed.signer,
    note: parsed.note,
    sources: sourceList.map((s) => ({ id: s.id, kind: s.kind, title: s.title, status: s.status })),
    unverified: unverified.map((s) => s.id),
    not_found: notFound.map((s) => s.id),
  };

  return { md: md.join("\n"), json };
}
