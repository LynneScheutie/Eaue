// eaue-career 领域逻辑：解析 profile/resume/interview、硬门槛校验、台账校验与交付渲染。
// 只用 node: 内置模块；不联网；所有日期来自 profile.md 的 \today 或 --today 参数。
// 日期运算基于 Date.UTC 纯数字，避免时区偏差；不读取系统当前时间。

const DAY_MS = 86400000;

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
const IQ_TYPES = new Set(["专业", "行为", "动机", "反问"]);

const ARG_RE = /\{([^{}]*)\}/g;
const REF_RE = /\[S(\d+)(?:@([^\]]*))?\]/g;

export class CareerError extends Error {
  constructor(message) {
    super(message);
    this.name = "CareerError";
  }
}

// ---------- 日期工具 ----------

export function parseDateKey(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s).trim());
  if (!m) throw new CareerError(`日期格式应为 YYYY-MM-DD：${s}`);
  const y = Number(m[1]);
  const mo = Number(m[2]) - 1;
  const d = Number(m[3]);
  const t = Date.UTC(y, mo, d);
  const back = new Date(t);
  if (
    back.getUTCFullYear() !== y ||
    back.getUTCMonth() !== mo ||
    back.getUTCDate() !== d
  ) {
    throw new CareerError(`日期不存在：${s}`);
  }
  return t;
}

export function diffDays(fromKey, toKey) {
  return Math.round((parseDateKey(toKey) - parseDateKey(fromKey)) / DAY_MS);
}

function collectAll(re, text) {
  const out = [];
  let m;
  re.lastIndex = 0;
  while ((m = re.exec(text)) !== null) out.push(m.slice(1));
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

// STAR 四段切分：分隔符为反斜杠加竖线（\|）。
export function splitStar(raw) {
  const parts = String(raw ?? "").split(/\\\|/);
  return parts.map((p) => p.trim());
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
  if (
    header.length !== LEDGER_COLUMNS.length ||
    header.some((h, i) => h !== LEDGER_COLUMNS[i])
  ) {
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
    if (!locator) errors.push(`来源定位为空：${id}`);
    rows.push({ id, kind, title, creator, date, container, locator, url, status, note });
  }

  const sources = new Map(rows.map((r) => [r.id, r]));
  return { sources, errors };
}

// 正文依据标记校验：S 号存在、定位非空、not_found 不得当依据、unverified 汇总警告。
export function checkReferences(text, ledger) {
  const errors = [];
  const unverified = [];
  const notFound = [];
  for (const ref of refsOf(text)) {
    const src = ledger.sources.get(ref.id);
    if (!src) {
      errors.push(`正文引用的来源 ${ref.id} 不在 sources.md 台账中`);
    } else if (!ref.locator) {
      errors.push(`来源 ${ref.id} 的定位标记为空，写法应为 [${ref.id}@定位]`);
    } else if (src.status === "not_found") {
      errors.push(`来源 ${ref.id} 状态为 not_found，不得在正文中作为依据使用`);
      notFound.push(ref.id);
    } else if (src.status === "unverified") {
      unverified.push(ref.id);
    }
  }
  return { errors, unverified, notFound };
}

// ---------- profile.md 解析 ----------

export function parseProfile(text, todayOverride) {
  if (typeof text !== "string" || text.trim() === "") {
    throw new CareerError("profile.md 为空，无法读取职业规划登记");
  }

  const todayMatch = /\\today\{([^}]+)\}/.exec(text);
  let today = (todayOverride ?? todayMatch?.[1] ?? "").trim();
  parseDateKey(today);

  const grade = /\\grade\{([^}]+)\}/.exec(text)?.[1]?.trim() ?? "";
  const school = /\\school\{([^}]+)\}/.exec(text)?.[1]?.trim() ?? "";
  const goal = /\\goal\{([^}]+)\}/.exec(text)?.[1]?.trim() ?? "";

  const deadlines = collectAll(
    /\\deadline\{([^}]+)\}\{([^}]+)\}\{([^}]+)\}\{([^}]+)\}/g,
    text,
  ).map(([id, item, date, source]) => {
    const d = date.trim();
    parseDateKey(d);
    return {
      id: id.trim(),
      item: item.trim(),
      date: d,
      source: source.trim(),
      expired: diffDays(today, d) < 0,
    };
  });

  const strengths = collectAll(
    /\\strength\{([^}]+)\}\{([^}]+)\}\{([^}]+)\}/g,
    text,
  ).map(([id, name, star]) => {
    const parts = splitStar(star);
    return { id: id.trim(), name: name.trim(), star: parts };
  });

  const gaps = collectAll(
    /\\gap\{([^}]+)\}\{([^}]+)\}\{([^}]+)\}/g,
    text,
  ).map(([id, weak, action]) => ({
    id: id.trim(),
    weak: weak.trim(),
    action: action.trim(),
  }));

  const milestones = collectAll(
    /\\milestone\{([^}]+)\}\{([^}]+)\}\{([^}]+)\}\{([^}]+)\}/g,
    text,
  ).map(([id, date, target, deliverable]) => {
    const d = date.trim();
    parseDateKey(d);
    return {
      id: id.trim(),
      date: d,
      target: target.trim(),
      deliverable: deliverable.trim(),
      afterToday: diffDays(today, d) > 0,
    };
  });

  const channels = collectAll(
    /\\channel\{([^}]+)\}\{([^}]+)\}\{([^}]+)\}/g,
    text,
  ).map(([id, direction, action]) => ({
    id: id.trim(),
    direction: direction.trim(),
    action: action.trim(),
  }));

  const risks = collectAll(
    /\\risk\{([^}]+)\}\{([^}]+)\}\{([^}]+)\}/g,
    text,
  ).map(([id, risk, response]) => ({
    id: id.trim(),
    risk: risk.trim(),
    response: response.trim(),
  }));

  return { today, grade, school, goal, deadlines, strengths, gaps, milestones, channels, risks };
}

// ---------- resume.md 解析 ----------

export function parseResume(text) {
  const exps = collectAll(
    /\\exp\{([^}]+)\}\{([^}]+)\}\{([^}]+)\}/g,
    text,
  ).map(([id, title, star]) => ({
    id: id.trim(),
    title: title.trim(),
    star: splitStar(star),
  }));
  const skills = collectAll(
    /\\skill\{([^}]+)\}\{([^}]+)\}\{([^}]+)\}/g,
    text,
  ).map(([id, skill, level]) => ({
    id: id.trim(),
    skill: skill.trim(),
    level: level.trim(),
  }));
  const edus = collectAll(
    /\\edu\{([^}]+)\}\{([^}]+)\}\{([^}]+)\}\{([^}]+)\}/g,
    text,
  ).map(([school, major, period, highlight]) => ({
    school: school.trim(),
    major: major.trim(),
    period: period.trim(),
    highlight: highlight.trim(),
  }));
  return { exps, skills, edus };
}

// ---------- interview.md 解析 ----------

export function parseInterview(text) {
  const iqs = collectAll(
    /\\iq\{([^}]+)\}\{([^}]+)\}\{([^}]+)\}\{([^}]+)\}/g,
    text,
  ).map(([id, type, question, answer]) => ({
    id: id.trim(),
    type: type.trim(),
    question: question.trim(),
    answer: answer.trim(),
  }));
  return { iqs };
}

// ---------- 硬门槛校验 ----------

function nonEmpty(errors, value, label) {
  if (!value) errors.push(`缺少必填项：${label}`);
}

export function validateProfile(profile) {
  const errors = [];
  const warnings = [];

  nonEmpty(errors, profile.grade, "\\grade{年级/学历背景}");
  nonEmpty(errors, profile.school, "\\school{院校}");
  nonEmpty(errors, profile.goal, "\\goal{目标方向}");

  if (profile.deadlines.length === 0) {
    errors.push("缺少 \\deadline{编号}{事项}{YYYY-MM-DD}{来源或待核实}，至少一条目标日期");
  }
  for (const d of profile.deadlines) {
    if (!d.source) errors.push(`${d.id} 来源字段为空，可写「待核实」`);
    if (d.expired) warnings.push(`${d.id}「${d.item}」日期 ${d.date} 已早于基准日期 ${profile.today}，已标记为「已过期」，请核实是否仍需跟进`);
  }

  if (profile.strengths.length === 0) {
    errors.push("缺少 \\strength{编号}{优势}{情境S|任务T|行动A|结果R}，至少一条");
  }
  for (const s of profile.strengths) {
    if (s.star.length !== 4 || s.star.some((p) => !p)) {
      errors.push(`${s.id} STAR 四要素必须齐全且非空，当前为：${s.star.join(" / ") || "（空）"}`);
    }
  }

  if (profile.gaps.length === 0) {
    errors.push("缺少 \\gap{编号}{短板}{补齐动作}，至少一条");
  }
  for (const g of profile.gaps) {
    if (!g.weak || !g.action) errors.push(`${g.id} 短板与补齐动作均不能为空`);
  }

  if (profile.milestones.length < 3) {
    errors.push(`里程碑 \\milestone 至少 3 条，当前 ${profile.milestones.length} 条`);
  }
  let prev = "";
  for (const m of profile.milestones) {
    const afterToday = diffDays(profile.today, m.date) > 0;
    if (!afterToday) {
      errors.push(`${m.id} 里程碑日期 ${m.date} 不晚于基准日期 ${profile.today}，须在 today 之后`);
    }
    if (prev && m.date < prev) {
      errors.push(`里程碑日期未按升序排列：${m.id} ${m.date} 早于前一里程碑 ${prev}`);
    }
    prev = m.date;
  }

  if (profile.channels.length < 2) {
    errors.push(`信息渠道 \\channel 至少 2 条，当前 ${profile.channels.length} 条`);
  }
  for (const c of profile.channels) {
    if (!c.direction || !c.action) errors.push(`${c.id} 渠道方向与要做的事均不能为空`);
  }

  if (profile.risks.length < 1) {
    errors.push("缺少 \\risk{编号}{风险}{应对}，至少一条");
  }
  for (const r of profile.risks) {
    if (!r.risk || !r.response) errors.push(`${r.id} 风险与应对均不能为空`);
  }

  return { errors, warnings };
}

export function validateResume(resume) {
  const errors = [];
  const warnings = [];
  if (resume.exps.length === 0) {
    errors.push("简历缺少 \\exp{编号}{经历标题}{情境S|任务T|行动A|结果R}，至少两条");
  }
  for (const e of resume.exps) {
    if (e.star.length !== 4 || e.star.some((p) => !p)) {
      errors.push(`${e.id} 经历 STAR 四要素必须齐全且非空，当前为：${e.star.join(" / ") || "（空）"}`);
    } else if (!/\d/.test(e.star[3])) {
      warnings.push(`${e.id}「${e.title}」结果段缺少量化数据（数字、比例或名次），建议补充可核对的成果`);
    }
  }
  if (resume.skills.length < 3) {
    errors.push(`技能 \\skill 至少 3 条，当前 ${resume.skills.length} 条`);
  }
  for (const k of resume.skills) {
    if (!k.skill || !k.level) errors.push(`${k.id} 技能名称与熟练度均不能为空`);
  }
  if (resume.edus.length === 0) {
    errors.push("简历缺少 \\edu{学校}{专业}{时间}{亮点}，至少一条");
  }
  return { errors, warnings };
}

export function validateInterview(interview) {
  const errors = [];
  if (interview.iqs.length < 5) {
    errors.push(`面试题 \\iq 至少 5 条，当前 ${interview.iqs.length} 条`);
  }
  for (const q of interview.iqs) {
    if (!IQ_TYPES.has(q.type)) {
      errors.push(`${q.id} 面试类型须为 专业|行为|动机|反问，当前为：${q.type || "（空）"}`);
    }
    if (!q.question) errors.push(`${q.id} 问题不能为空`);
    if (!q.answer) errors.push(`${q.id} 回答要点不能为空`);
  }
  return { errors, warnings: [] };
}

// ---------- 渲染 ----------

const TYPE_LABELS = {
  专业: "专业知识",
  行为: "行为经历",
  动机: "动机与规划",
  反问: "反问环节",
};

export function renderCareerMarkdown(profile, ledgerSummary, warnings) {
  const lines = [];
  lines.push("# 职业规划");
  lines.push("");
  lines.push(`- 基准日期 today：${profile.today}`);
  lines.push(`- 年级/学历背景：${profile.grade}`);
  lines.push(`- 院校：${profile.school}`);
  lines.push(`- 目标方向：${profile.goal}`);
  lines.push("");

  lines.push("## 一、背景与目标");
  lines.push("");
  lines.push(`本人为 ${profile.grade}，就读于 ${profile.school}；现阶段目标为：${profile.goal}。`);
  lines.push("");
  if (profile.channels.length) {
    lines.push("### 信息渠道与人脉方向");
    lines.push("");
    for (const c of profile.channels) {
      lines.push(`- ${c.id} ${c.direction}：${c.action}`);
    }
    lines.push("");
  }

  lines.push("## 二、倒计时时间线表");
  lines.push("");
  lines.push("| 编号 | 事项 | 日期 | 距今天数 | 来源/核验 | 状态 |");
  lines.push("|---|---|---|---|---|---|");
  const deadlines = [...profile.deadlines].sort((a, b) =>
    a.date.localeCompare(b.date) || a.id.localeCompare(b.id),
  );
  for (const d of deadlines) {
    const days = diffDays(profile.today, d.date);
    const status = d.expired ? "已过期" : days === 0 ? "今天" : "待跟进";
    lines.push(`| ${d.id} | ${d.item} | ${d.date} | ${days} 天 | ${d.source} | ${status} |`);
  }
  lines.push("");

  lines.push("## 三、能力盘点（STAR 优势）");
  lines.push("");
  for (const s of profile.strengths) {
    const [situ, task, action, result] = s.star;
    lines.push(`### ${s.id} ${s.name}`);
    lines.push("");
    lines.push(`- 情境 S：${situ ?? ""}`);
    lines.push(`- 任务 T：${task ?? ""}`);
    lines.push(`- 行动 A：${action ?? ""}`);
    lines.push(`- 结果 R：${result ?? ""}`);
    lines.push("");
  }

  lines.push("## 四、补齐计划");
  lines.push("");
  lines.push("| 编号 | 短板 | 补齐动作 |");
  lines.push("|---|---|---|");
  for (const g of profile.gaps) {
    lines.push(`| ${g.id} | ${g.weak} | ${g.action} |`);
  }
  lines.push("");

  lines.push("## 五、里程碑路线");
  lines.push("");
  lines.push("| 编号 | 日期 | 阶段目标 | 可交付产出 | 距今天数 |");
  lines.push("|---|---|---|---|---|");
  for (const m of profile.milestones) {
    const days = diffDays(profile.today, m.date);
    lines.push(`| ${m.id} | ${m.date} | ${m.target} | ${m.deliverable} | ${days} 天 |`);
  }
  lines.push("");

  lines.push("## 六、信息核查清单");
  lines.push("");
  const pending = deadlines.filter((d) => d.source === "待核实");
  if (pending.length) {
    lines.push("以下事项的时间与政策尚待核实，投递或报名前须回到官方公告复核：");
    lines.push("");
    for (const d of pending) {
      lines.push(`- ${d.id} ${d.item}（登记日期 ${d.date}，来源：待核实）`);
    }
    lines.push("");
  }
  if (ledgerSummary.unverified.length) {
    lines.push(`未核验来源 ${ledgerSummary.unverified.length} 条：${ledgerSummary.unverified.join("、")}；引用内容须回到官方原文复核后再使用。`);
    lines.push("");
  }
  if (profile.risks.length) {
    lines.push("### 风险与应对");
    lines.push("");
    for (const r of profile.risks) {
      lines.push(`- ${r.id} ${r.risk}：${r.response}`);
    }
    lines.push("");
  }

  if (warnings.length) {
    lines.push("## 七、编译提示");
    lines.push("");
    for (const w of warnings) lines.push(`- ${w}`);
    lines.push("");
  }

  lines.push("> 本规划由脚本按固定规则生成；考试、招录与申请的具体时间以官方公告为准，脚本不内置政策日历。");
  lines.push("");
  return lines.join("\n");
}

export function renderResumeMarkdown(resume) {
  const lines = [];
  lines.push("# 个人简历（一页式 STAR）");
  lines.push("");
  lines.push("## 教育背景");
  lines.push("");
  for (const e of resume.edus) {
    lines.push(`- ${e.school}｜${e.major}｜${e.period}｜亮点：${e.highlight}`);
  }
  lines.push("");
  lines.push("## 实习与经历");
  lines.push("");
  for (const exp of resume.exps) {
    const [situ, task, action, result] = exp.star;
    lines.push(`### ${exp.id} ${exp.title}`);
    lines.push("");
    lines.push(`- 情境：${situ ?? ""}`);
    lines.push(`- 任务：${task ?? ""}`);
    lines.push(`- 行动：${action ?? ""}`);
    lines.push(`- 结果：${result ?? ""}`);
    lines.push("");
  }
  lines.push("## 技能清单");
  lines.push("");
  for (const k of resume.skills) {
    lines.push(`- ${k.skill}：${k.level}`);
  }
  lines.push("");
  return lines.join("\n");
}

export function renderInterviewMarkdown(interview) {
  const lines = [];
  lines.push("# 面试准备");
  lines.push("");
  lines.push("## 问题与回答要点");
  lines.push("");
  lines.push("| 编号 | 类型 | 问题 | 回答要点 |");
  lines.push("|---|---|---|---|");
  for (const q of interview.iqs) {
    lines.push(`| ${q.id} | ${TYPE_LABELS[q.type] ?? q.type} | ${q.question} | ${q.answer} |`);
  }
  lines.push("");
  const grouped = {};
  for (const q of interview.iqs) {
    (grouped[q.type] ??= []).push(q);
  }
  for (const [type, list] of Object.entries(grouped)) {
    lines.push(`## ${TYPE_LABELS[type] ?? type}（${list.length} 题）`);
    lines.push("");
    for (const q of list) {
      lines.push(`- **${q.question}**`);
      lines.push(`  - 回答要点：${q.answer}`);
    }
    lines.push("");
  }
  return lines.join("\n");
}
