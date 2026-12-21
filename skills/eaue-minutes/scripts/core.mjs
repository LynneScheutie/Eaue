// eaue-minutes 会议纪要与待办跟踪：解析、硬门槛校验与交付物渲染。
// 只用 node: 内置模块；不联网；不依赖当前工作目录；不生成时间戳。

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
const ACTION_STATUSES = new Set(["待办", "进行中", "已完成"]);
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

// 隐私敏感信息正则：完整手机号、完整身份证号、完整银行卡号。
// 打码形式（如 138****5678）含星号，不会命中。
const PHONE_RE = /(?<!\d)1[3-9]\d{9}(?!\d)/gu;
const ID_RE = /(?<!\d)\d{17}[\dXx](?!\d)/gu;
const BANK_RE = /(?<!\d)\d{16,19}(?!\d)/gu;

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
  while ((m = REF_RE.exec(text ?? "")) !== null) {
    refs.push({ id: `S${m[1]}`, locator: (m[2] ?? "").trim() });
  }
  return refs;
}

// 提取关联的 A / D 编号，如「A1,D2」→ ["A1", "D2"]。
function refIds(text) {
  const out = [];
  const re = /[AD]\d+/g;
  let m;
  while ((m = re.exec(text ?? "")) !== null) out.push(m[0]);
  return [...new Set(out)];
}

// 校验 YYYY-MM-DD 为真实日历日期；非法返回 null。
export function normalizeDate(value) {
  const v = (value ?? "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const [y, mo, d] = v.split("-").map(Number);
  if (mo < 1 || mo > 12) return null;
  const daysInMonth = [31, (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 29 : 28, 31, 30, 31, 30, 31, 30, 31, 30, 31];
  if (d < 1 || d > daysInMonth[mo - 1]) return null;
  return v;
}

// 纯数字日期比较：a < b 返回 -1，相等 0，a > b 返回 1；任一非法返回 null。
export function compareDate(a, b) {
  const pa = normalizeDate(a);
  const pb = normalizeDate(b);
  if (!pa || !pb) return null;
  const [ay, am, ad] = pa.split("-").map(Number);
  const [by, bm, bd] = pb.split("-").map(Number);
  const ua = Date.UTC(ay, am - 1, ad);
  const ub = Date.UTC(by, bm - 1, bd);
  return ua < ub ? -1 : ua > ub ? 1 : 0;
}

// ---------- 隐私扫描 ----------

export function scanPrivacy(text, fileLabel) {
  const hits = [];
  const lines = (text ?? "").split(/\r?\n/);
  const add = (kind, lineNo, value) => {
    if (!hits.some((h) => h.file === fileLabel && h.line === lineNo && h.kind === kind && h.value === value)) {
      hits.push({ file: fileLabel, line: lineNo, kind, value });
    }
  };
  lines.forEach((line, i) => {
    let m;
    PHONE_RE.lastIndex = 0;
    while ((m = PHONE_RE.exec(line)) !== null) add("手机号", i + 1, m[0]);
    ID_RE.lastIndex = 0;
    while ((m = ID_RE.exec(line)) !== null) add("身份证号", i + 1, m[0]);
    BANK_RE.lastIndex = 0;
    while ((m = BANK_RE.exec(line)) !== null) add("银行卡号", i + 1, m[0]);
  });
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

// ---------- minutes.md 解析 ----------

export function parseMinutes(text) {
  const out = {
    title: "",
    date: "",
    time: "",
    place: "",
    host: "",
    attendees: "",
    absent: "",
    dissent: "",
    next: "",
    note: "",
    agendas: [],
    discusses: [],
    decisions: [],
    actions: [],
  };
  let block = null;

  const appendBlock = (line) => {
    if (!block) return;
    out[block] = out[block] ? `${out[block]}\n${line}` : line;
  };

  for (const raw of (text ?? "").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const cmdMatch = /^\\([a-z]+)/.exec(line);
    if (!cmdMatch) {
      appendBlock(line);
      continue;
    }
    const cmd = cmdMatch[1];
    const args = argsOf(line);
    switch (cmd) {
      case "title":
        out.title = args[0] ?? "";
        block = null;
        break;
      case "date":
        out.date = args[0] ?? "";
        block = null;
        break;
      case "time":
        out.time = args[0] ?? "";
        block = null;
        break;
      case "place":
        out.place = args[0] ?? "";
        block = null;
        break;
      case "host":
        out.host = args[0] ?? "";
        block = null;
        break;
      case "attendees":
        out.attendees = args[0] ?? "";
        block = "attendees";
        break;
      case "absent":
        out.absent = args[0] ?? "";
        block = "absent";
        break;
      case "agenda":
        out.agendas.push({ id: args[0] ?? "", text: args[1] ?? "" });
        block = null;
        break;
      case "discuss":
        out.discusses.push({ id: args[0] ?? "", text: args[1] ?? "" });
        block = null;
        break;
      case "decision":
        out.decisions.push({ id: args[0] ?? "", text: args[1] ?? "", agenda: args[2] ?? "" });
        block = null;
        break;
      case "action":
        out.actions.push({
          id: args[0] ?? "",
          text: args[1] ?? "",
          owner: args[2] ?? "",
          due: args[3] ?? "",
          ref: args[4] ?? "",
          status: args[5] ?? "",
        });
        block = null;
        break;
      case "dissent":
        out.dissent = args[0] ?? "";
        block = "dissent";
        break;
      case "next":
        out.next = args[0] ?? "";
        block = "next";
        break;
      case "note":
        out.note = args[0] ?? "";
        block = "note";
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

  if (!parsed.title.trim()) errors.push("缺少 \\title{} 会议名称");
  if (!parsed.date.trim()) {
    errors.push("缺少 \\date{} 会议日期");
  } else if (normalizeDate(parsed.date) === null) {
    errors.push(`\\date{} 日期应为合法 YYYY-MM-DD：${parsed.date || "（空）"}`);
  }
  if (!parsed.time.trim()) errors.push("缺少 \\time{} 起止时间");
  if (!parsed.place.trim()) errors.push("缺少 \\place{} 会议地点");
  if (!parsed.host.trim()) errors.push("缺少 \\host{} 主持人");
  if (!parsed.attendees.trim()) errors.push("缺少 \\attendees{} 出席名单");
  if (!parsed.next.trim()) errors.push("缺少 \\next{} 下次会议安排");

  // 议题
  if (parsed.agendas.length === 0) errors.push("至少需要一条 \\agenda{} 议题");
  const agendaIds = new Set(parsed.agendas.map((a) => a.id));
  const agendaCheck = continuousIds(parsed.agendas.map((a) => a.id), "A");
  if (!agendaCheck.ok) errors.push(`议题编号：${agendaCheck.reason}`);
  for (const a of parsed.agendas) {
    if (!a.text) errors.push(`${a.id} 议题内容为空`);
  }

  // 每个议题至少一条讨论
  const discussCount = new Map();
  for (const d of parsed.discusses) {
    if (!agendaIds.has(d.id)) {
      errors.push(`\\discuss{} 引用的议题 ${d.id} 不存在`);
      continue;
    }
    if (!d.text) errors.push(`${d.id} 讨论要点为空`);
    discussCount.set(d.id, (discussCount.get(d.id) ?? 0) + 1);
  }
  for (const a of parsed.agendas) {
    if ((discussCount.get(a.id) ?? 0) === 0) errors.push(`议题 ${a.id} 至少需要一条 \\discuss{} 讨论要点`);
  }

  // 决议
  const decisionIds = new Set(parsed.decisions.map((d) => d.id));
  if (parsed.decisions.length > 0) {
    const decisionCheck = continuousIds(parsed.decisions.map((d) => d.id), "D");
    if (!decisionCheck.ok) errors.push(`决议编号：${decisionCheck.reason}`);
  }
  for (const d of parsed.decisions) {
    if (!d.text) errors.push(`${d.id} 决议内容为空`);
    if (!agendaIds.has(d.agenda)) errors.push(`${d.id} 引用的议题 ${d.agenda} 不存在`);
  }

  // 待办
  if (parsed.actions.length === 0) errors.push("\\action{} 至少需要一条待办事项");
  if (parsed.actions.length > 0) {
    const actionCheck = continuousIds(parsed.actions.map((t) => t.id), "T");
    if (!actionCheck.ok) errors.push(`待办编号：${actionCheck.reason}`);
  }
  for (const t of parsed.actions) {
    if (!t.text) errors.push(`${t.id} 待办事项为空`);
    if (!t.owner.trim()) errors.push(`${t.id} 负责人为空`);
    if (normalizeDate(t.due) === null) {
      errors.push(`${t.id} 截止日应为合法 YYYY-MM-DD：${t.due || "（空）"}`);
    }
    if (!ACTION_STATUSES.has(t.status)) {
      errors.push(`${t.id} 状态必须为 待办/进行中/已完成，当前为：${t.status || "（空）"}`);
    }
    const refs = refIds(t.ref);
    if (refs.length === 0) errors.push(`${t.id} 缺少关联议题或决议编号`);
    for (const r of refs) {
      const ok = r.startsWith("A") ? agendaIds.has(r) : decisionIds.has(r);
      if (!ok) errors.push(`${t.id} 关联的议题或决议 ${r} 不存在`);
    }
  }

  // 议题覆盖：每个议题至少被一条决议关联，或被一条待办关联（待办可经决议落到议题）。
  const covered = new Set();
  for (const d of parsed.decisions) {
    if (agendaIds.has(d.agenda)) covered.add(d.agenda);
  }
  for (const t of parsed.actions) {
    for (const r of refIds(t.ref)) {
      if (r.startsWith("A") && agendaIds.has(r)) {
        covered.add(r);
      } else if (r.startsWith("D") && decisionIds.has(r)) {
        const d = parsed.decisions.find((x) => x.id === r);
        if (d && agendaIds.has(d.agenda)) covered.add(d.agenda);
      }
    }
  }
  for (const a of parsed.agendas) {
    if (!covered.has(a.id)) errors.push(`议题 ${a.id} 既没有关联决议，也没有关联待办`);
  }

  // 逾期警示（不退出 1）
  const meetingDate = normalizeDate(parsed.date);
  if (meetingDate) {
    for (const t of parsed.actions) {
      if (normalizeDate(t.due) && compareDate(t.due, meetingDate) === -1) {
        warnings.push(`【已逾期】${t.id} 截止日 ${t.due} 早于会议日期 ${meetingDate}（负责人：${t.owner || "未填"}）`);
      }
    }
  }

  // 来源引用校验
  const referenced = new Set();
  const collect = (text) => {
    for (const r of refsOf(text)) referenced.add(r.id);
  };
  collect(parsed.title);
  collect(parsed.next);
  collect(parsed.dissent);
  collect(parsed.note);
  for (const a of parsed.agendas) collect(a.text);
  for (const d of parsed.discusses) collect(d.text);
  for (const d of parsed.decisions) collect(d.text);
  for (const t of parsed.actions) collect(t.text);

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

// ---------- CSV ----------

export function csvCell(value) {
  const v = String(value ?? "");
  if (/[",\n\r]/.test(v)) return `"${v.replace(/"/g, '""')}"`;
  return v;
}

export function csvRow(cells) {
  return cells.map(csvCell).join(",");
}

// ---------- 交付物渲染 ----------

function refLabel(ref, parsed) {
  const labels = refIds(ref).map((r) => {
    if (r.startsWith("A")) {
      const a = parsed.agendas.find((x) => x.id === r);
      return a ? `${r} ${a.text}` : r;
    }
    const d = parsed.decisions.find((x) => x.id === r);
    return d ? `${r} 决议` : r;
  });
  return labels.join("；");
}

export function render(parsed, ledger) {
  const { sources } = ledger;
  const sourceList = [...sources.values()];
  const unverified = sourceList.filter((s) => s.status === "unverified");
  const notFound = sourceList.filter((s) => s.status === "not_found");

  const overdueIds = new Set();
  for (const t of parsed.actions) {
    if (normalizeDate(t.due) && compareDate(t.due, parsed.date) === -1) overdueIds.add(t.id);
  }
  const overdueMark = (t) => (overdueIds.has(t.id) ? "【已逾期】" : "");

  const md = [];
  md.push(`# ${parsed.title}`);
  md.push("");
  md.push("## 会议信息");
  md.push("");
  md.push("| 项目 | 内容 |");
  md.push("|---|---|");
  md.push(`| 会议日期 | ${parsed.date} |`);
  md.push(`| 起止时间 | ${parsed.time} |`);
  md.push(`| 地点 | ${parsed.place} |`);
  md.push(`| 主持人 | ${parsed.host} |`);
  md.push(`| 出席人员 | ${parsed.attendees.replace(/\n/g, "、")} |`);
  md.push(`| 缺席人员 | ${parsed.absent || "无"} |`);
  md.push("");

  md.push("## 议题与讨论");
  md.push("");
  for (const a of parsed.agendas) {
    md.push(`### ${a.id} ${a.text}`);
    md.push("");
    const talks = parsed.discusses.filter((d) => d.id === a.id);
    for (const t of talks) md.push(`- ${t.text}`);
    md.push("");
  }

  md.push("## 决议");
  md.push("");
  md.push("| 编号 | 决议或结论 | 关联议题 |");
  md.push("|---|---|---|");
  for (const d of parsed.decisions) md.push(`| ${d.id} | ${d.text} | ${d.agenda} |`);
  md.push("");

  md.push("## 待办事项");
  md.push("");
  md.push("| 编号 | 事项 | 负责人 | 截止日 | 状态 | 关联议题 |");
  md.push("|---|---|---|---|---|---|");
  for (const t of parsed.actions) {
    const dueCell = overdueIds.has(t.id) ? `${t.due}【已逾期】` : t.due;
    md.push(`| ${t.id} | ${t.text} | ${t.owner} | ${dueCell} | ${t.status} | ${refLabel(t.ref, parsed)} |`);
  }
  md.push("");

  md.push("## 少数意见");
  md.push("");
  md.push(parsed.dissent || "无");
  md.push("");

  md.push("## 下次会议");
  md.push("");
  md.push(parsed.next);
  md.push("");

  md.push("## 说明");
  md.push("");
  if (parsed.note) md.push(parsed.note);
  if (unverified.length) {
    md.push(`未核验来源 ${unverified.length} 条：${unverified.map((s) => s.id).join("、")}；引用内容须回到官方原文复核后再使用。`);
  }
  if (notFound.length) {
    md.push(`未找到原文的来源 ${notFound.length} 条：${notFound.map((s) => s.id).join("、")}；未作为依据引用。`);
  }
  md.push("");

  const csvLines = ["编号,待办事项,负责人,截止日,状态,关联议题或决议"];
  for (const t of parsed.actions) {
    csvLines.push(csvRow([t.id, t.text, t.owner, t.due, `${t.status}${overdueMark(t)}`, refLabel(t.ref, parsed)]));
  }
  const csv = `${csvLines.join("\n")}\n`;

  const json = {
    title: parsed.title,
    date: parsed.date,
    time: parsed.time,
    place: parsed.place,
    host: parsed.host,
    attendees: parsed.attendees,
    absent: parsed.absent,
    agendas: parsed.agendas,
    discusses: parsed.discusses,
    decisions: parsed.decisions,
    actions: parsed.actions.map((t) => ({ ...t, overdue: overdueIds.has(t.id) })),
    dissent: parsed.dissent,
    next: parsed.next,
    note: parsed.note,
    sources: sourceList.map((s) => ({ id: s.id, kind: s.kind, title: s.title, status: s.status })),
    unverified: unverified.map((s) => s.id),
    not_found: notFound.map((s) => s.id),
  };

  return { md: md.join("\n"), csv, json };
}
