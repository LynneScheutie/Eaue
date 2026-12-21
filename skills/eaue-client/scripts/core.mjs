// eaue-client 核心解析、硬门槛校验与交付渲染。
// 只用 node: 内置模块；不联网；不依赖当前工作目录；不生成时间戳。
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
const FACT_SOURCES = new Set(["已知", "当事人陈述", "待核实"]);

// ---------- 来源台账 ----------

export function parseSources(raw) {
  const records = new Map();
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("|")) continue;
    const cells = trimmed.split("|").slice(1, -1).map((x) => x.trim());
    if (cells[0] === "id" || cells[0].includes("---")) continue;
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

// ---------- 命令解析 ----------

// 解析 \cmd{ID}{arg}...；返回数组，首项为编号，其后为各参数（均已去首尾空白）。
function rows(raw, name, arity) {
  const args = Array.from({ length: arity }, () => "([^{}]*)");
  const re = new RegExp(`\\\\${name}\\s*\\{([A-Z]\\d+)\\}\\s*\\{${args.join("}\\s*{")}\\}`, "g");
  const out = [];
  for (const m of raw.matchAll(re)) out.push(m.slice(1).map((x) => x.trim()));
  return out;
}

// 无编号命令（如 \client{化名}）。
function rowsNoId(raw, name, arity) {
  const args = Array.from({ length: arity }, () => "([^{}]*)");
  const re = new RegExp(`\\\\${name}\\s*\\{${args.join("}\\s*{")}\\}`, "g");
  const out = [];
  for (const m of raw.matchAll(re)) out.push(m.slice(1).map((x) => x.trim()));
  return out;
}

const CITE_RE = /\[S(\d+)@([^\]]*)\]/g;

export function extractCitations(text) {
  const cites = [];
  for (const m of text.matchAll(CITE_RE)) {
    cites.push({ id: `S${m[1]}`, locator: m[2].trim() });
  }
  return cites;
}

function readText(path, missingHint) {
  try {
    return readFileSync(path, "utf8").replace(/^\uFEFF/u, "");
  } catch {
    throw new Error(missingHint);
  }
}

// ---------- 日期解析 ----------

// 接受 YYYY-MM-DD、YYYY-MM、约 YYYY-MM-DD、约 YYYY-MM；返回可比较的键与是否约记。
export function parseDate(raw) {
  let s = raw.trim();
  const approx = s.startsWith("约");
  if (approx) s = s.slice(1).trim();
  const m = /^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?$/u.exec(s);
  if (!m) throw new Error(`日期格式非法：${raw}（应为 YYYY-MM-DD、YYYY-MM 或「约 …」）`);
  const year = Number(m[1]);
  const month = m[2] ? Number(m[2]) : 1;
  const day = m[3] ? Number(m[3]) : 1;
  if (month < 1 || month > 12) throw new Error(`日期月份非法：${raw}`);
  const daysInMonth = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  let maxDay = daysInMonth[month - 1];
  if (month === 2 && (year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0))) maxDay = 29;
  if (day < 1 || day > maxDay) throw new Error(`日期日期非法：${raw}`);
  const pad = (n) => String(n).padStart(2, "0");
  return { key: `${year}-${pad(month)}-${pad(day)}`, approx };
}

// 编号连续性校验：出现顺序必须为 P1、P2……
function checkContinuous(ids, prefix, label) {
  const expected = ids.map((_, i) => `${prefix}${i + 1}`);
  for (let i = 0; i < expected.length; i += 1) {
    if (ids[i] !== expected[i]) {
      throw new Error(`${label} 编号应连续为 ${expected.join("、")}，实际第 ${i + 1} 条为 ${ids[i]}`);
    }
  }
}

// ---------- 主解析与校验 ----------

export function compileTask(dir, { hasInterview } = {}) {
  const intakePath = join(dir, "intake.md");
  const sourcesPath = join(dir, "sources.md");
  const intakeRaw = readText(intakePath, "缺少 intake.md：请按 references/format.md 起草咨询建档工作件");
  const sourcesRaw = readText(sourcesPath, "缺少 sources.md：请按统一十列格式登记来源台账");
  const sources = parseSources(sourcesRaw);
  const warnings = [];

  // 当事人与诉求
  const client = rowsNoId(intakeRaw, "client", 1).at(0)?.[0] ?? "";
  const question = rowsNoId(intakeRaw, "question", 1).at(0)?.[0] ?? "";
  if (!client) throw new Error("intake.md 缺少 \\client{化名}");
  if (!question) throw new Error("intake.md 缺少 \\question{核心诉求}");

  // 事实
  const facts = rows(intakeRaw, "fact", 2).map(([id, text, source]) => ({ id, text, source }));
  if (!facts.length) throw new Error("intake.md 至少需要一个 \\fact{F1}{事实}{来源}");
  for (const f of facts) {
    if (!FACT_SOURCES.has(f.source)) {
      throw new Error(`事实 ${f.id} 来源非法：${f.source}（只能是 已知/当事人陈述/待核实）`);
    }
    if (!f.text) throw new Error(`事实 ${f.id} 内容不得为空`);
  }
  const factIds = new Set(facts.map((f) => f.id));

  // 时间线（首参数为日期，不是编号）
  const eventsRaw = [];
  for (const m of intakeRaw.matchAll(/\\event\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g)) {
    eventsRaw.push({ id: m[1].trim(), text: m[2].trim() });
  }
  const events = [];
  let prevKey = "";
  for (const ev of eventsRaw) {
    const parsed = parseDate(ev.id);
    if (parsed.key < prevKey) throw new Error(`时间线日期非降序：${ev.id} 早于前一事件`);
    prevKey = parsed.key;
    events.push({ ...ev, date: ev.id, parsed });
  }

  // 争点
  const issues = rows(intakeRaw, "issue", 1).map(([id, text]) => ({ id, text }));
  if (!issues.length) throw new Error("intake.md 至少需要一个 \\issue{I1}{法律问题}");
  checkContinuous(issues.map((i) => i.id), "I", "争点");
  const issueIds = new Set(issues.map((i) => i.id));

  // 法律分析
  const advice = rows(intakeRaw, "advice", 3).map(([id, issueId, analysis, conclusion]) => ({
    id, issueId, analysis, conclusion, citations: [],
  }));
  if (!advice.length) throw new Error("intake.md 至少需要一条 \\advice{A1}{I1}{分析}{结论}");
  for (const a of advice) {
    if (!issueIds.has(a.issueId)) {
      throw new Error(`\\advice ${a.id} 引用了不存在的争点 ${a.issueId}`);
    }
    const cites = extractCitations(`${a.analysis} ${a.conclusion}`);
    a.citations = cites;
    const hasBasis = cites.length > 0 || /待核验/.test(`${a.analysis} ${a.conclusion}`);
    if (!hasBasis) {
      throw new Error(`\\advice ${a.id} 既无 [S#@…] 依据标记，也未写「待核验」`);
    }
  }
  for (const issue of issues) {
    if (!advice.some((a) => a.issueId === issue.id)) {
      throw new Error(`争点 ${issue.id} 缺少对应的 \\advice 法律分析`);
    }
  }

  // 方案
  const options = rows(intakeRaw, "option", 3).map(([id, name, prosCons, risk]) => ({
    id, name, prosCons, risk,
  }));
  if (options.length < 2) throw new Error(`\\option 方案至少 2 条，实际 ${options.length}`);
  for (const o of options) {
    if (!o.name) throw new Error(`方案 ${o.id} 名称不得为空`);
    if (!o.prosCons) throw new Error(`方案 ${o.id} 利弊分析不得为空`);
    if (!o.risk) throw new Error(`方案 ${o.id} 成本/风险不得为空`);
  }

  // 行动事项
  const todos = rows(intakeRaw, "todo", 2).map(([id, action, deadline]) => ({ id, action, deadline }));
  if (!todos.length) throw new Error("intake.md 至少需要一条 \\todo{T1}{行动事项}{期限或时限说明}");
  for (const t of todos) {
    if (!t.action) throw new Error(`行动事项 ${t.id} 内容不得为空`);
    if (!t.deadline) throw new Error(`行动事项 ${t.id} 期限或时限说明不得为空`);
  }

  // 待确认问题
  const followups = rows(intakeRaw, "followup", 1).map(([id, text]) => ({ id, text }));

  // 局限与伦理
  const limits = rowsNoId(intakeRaw, "limits", 1).at(0)?.[0] ?? "";
  const ethics = rowsNoId(intakeRaw, "ethics", 1).at(0)?.[0] ?? "";
  if (!limits) throw new Error("intake.md 缺少 \\limits{局限说明}");
  if (!ethics) throw new Error("intake.md 缺少 \\ethics{伦理声明}");

  // 依据标记校验（全文出现的位置标记均须合规）
  const citations = [];
  for (const cite of extractCitations(intakeRaw)) {
    if (!citations.some((c) => c.id === cite.id && c.locator === cite.locator)) citations.push(cite);
  }
  for (const cite of citations) {
    const record = sources.get(cite.id);
    if (!record) throw new Error(`依据标记 [${cite.id}@${cite.locator}] 在 sources.md 中不存在`);
    if (record.status === "not_found") {
      throw new Error(`来源 ${cite.id} 状态为 not_found，不得在正文充当依据`);
    }
    if (record.status === "unverified") {
      warnings.push(`来源 ${cite.id}（${record.title || "未题名"}）为 unverified，正式引用前需核对原文`);
    }
  }

  // 访谈提纲（可选）
  let slots = [];
  if (hasInterview) {
    const interviewPath = join(dir, "interview.md");
    const interviewRaw = readText(interviewPath, "缺少 interview.md：请按 references/format.md 起草访谈提纲");
    slots = rows(interviewRaw, "slot", 3).map(([id, stage, question, purpose]) => ({
      id, stage, question, purpose,
    }));
    if (slots.length < 4) throw new Error(`\\slot 访谈阶段至少 4 条，实际 ${slots.length}`);
    checkContinuous(slots.map((s) => s.id), "S", "访谈阶段");
    for (const s of slots) {
      if (!s.stage) throw new Error(`访谈阶段 ${s.id} 主题不得为空`);
      if (!s.question) throw new Error(`访谈阶段 ${s.id} 问题不得为空`);
      if (!s.purpose) throw new Error(`访谈阶段 ${s.id} 目的不得为空`);
    }
  }

  return {
    client,
    question,
    facts,
    events,
    issues,
    advice,
    options,
    todos,
    followups,
    limits,
    ethics,
    slots,
    citations,
    sources: [...sources.values()],
    warnings,
    factIds,
  };
}

// ---------- 交付渲染 ----------

function citeLabel(cite) {
  return `[${cite.id}@${cite.locator}]`;
}

export function renderOpinion(result) {
  const lines = [];
  lines.push("# 法律咨询意见书");
  lines.push("");
  lines.push(`> 当事人：${result.client}｜场景：模拟咨询（教学用，当事人与案情已匿名化）`);
  lines.push("");
  lines.push("## 一、事实摘要");
  lines.push("");
  for (const source of ["已知", "当事人陈述", "待核实"]) {
    const group = result.facts.filter((f) => f.source === source);
    lines.push(`### ${source}`);
    if (!group.length) {
      lines.push("- 无。");
    } else {
      for (const f of group) lines.push(`- ${f.id}：${f.text}`);
    }
    lines.push("");
  }
  lines.push("### 时间线");
  if (!result.events.length) {
    lines.push("- 无登记事件。");
  } else {
    for (const ev of result.events) {
      const mark = ev.parsed.approx ? "约记" : "登记";
      lines.push(`- ${ev.date}（${mark}）：${ev.text}`);
    }
  }
  lines.push("");
  lines.push("## 二、法律分析");
  lines.push("");
  for (const issue of result.issues) {
    lines.push(`### ${issue.id} ${issue.text}`);
    for (const a of result.advice.filter((x) => x.issueId === issue.id)) {
      lines.push(`- ${a.id}：分析：${a.analysis}`);
      lines.push(`  - 结论：${a.conclusion}`);
      if (a.citations.length) lines.push(`  - 依据：${a.citations.map(citeLabel).join("")}`);
      else lines.push("  - 依据：待核验");
    }
    lines.push("");
  }
  lines.push("## 三、方案比较");
  lines.push("");
  lines.push("| 编号 | 方案 | 利弊 | 成本/风险 |");
  lines.push("|---|---|---|---|");
  for (const o of result.options) {
    lines.push(`| ${o.id} | ${o.name} | ${o.prosCons} | ${o.risk} |`);
  }
  lines.push("");
  lines.push("## 四、风险与局限");
  lines.push("");
  lines.push(result.limits);
  lines.push("");
  if (result.warnings.length) {
    lines.push("### 未核验提示");
    for (const w of result.warnings) lines.push(`- ${w}`);
    lines.push("");
  }
  lines.push("## 五、行动清单");
  lines.push("");
  for (const t of result.todos) {
    lines.push(`- ${t.id}：${t.action}（期限/时限：${t.deadline}）`);
  }
  lines.push("");
  lines.push("## 六、还需确认的问题");
  lines.push("");
  if (!result.followups.length) {
    lines.push("- 无登记待确认问题。");
  } else {
    for (const f of result.followups) lines.push(`- ${f.id}：${f.text}`);
  }
  lines.push("");
  lines.push("## 七、声明");
  lines.push("");
  lines.push(result.ethics);
  lines.push("");
  lines.push("本意见书为学习辅助材料，不构成正式法律意见；法条、司法解释、案例与文献以官方文本为准。");
  lines.push("");
  lines.push("## 参考来源");
  lines.push("");
  for (const rec of result.sources) {
    const loc = rec.locator ? `（${rec.locator}）` : "";
    lines.push(`- [${rec.id}] ${rec.title}${loc}｜${rec.creator || ""}｜${rec.date || ""}｜${rec.container || ""}｜状态：${rec.status}${rec.note ? `｜备注：${rec.note}` : ""}`);
  }
  lines.push("");
  return lines.join("\n");
}

export function renderInterview(result) {
  const lines = [];
  lines.push("# 访谈提纲");
  lines.push("");
  lines.push(`> 当事人：${result.client}｜场景：模拟访谈（教学用，已匿名化）`);
  lines.push("");
  for (const s of result.slots) {
    lines.push(`## ${s.id} ${s.stage}`);
    lines.push("");
    lines.push(`- 要问的问题：${s.question}`);
    lines.push(`- 目的：${s.purpose}`);
    lines.push("");
  }
  return lines.join("\n");
}
