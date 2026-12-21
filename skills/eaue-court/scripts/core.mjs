// eaue-court 庭审观摩与旁听报告：解析、硬门槛校验与交付物渲染。
// 只用 node: 内置模块；不联网；不依赖当前工作目录；不生成时间戳。

export const PROCEDURES = new Set([
  "民事一审",
  "民事二审",
  "刑事一审",
  "行政一审",
  "仲裁庭审",
  "模拟庭审",
]);

export const MODES = new Set(["线下", "线上"]);

export const PARTY_POSITIONS = new Set([
  "原告",
  "被告",
  "控方",
  "辩方",
  "第三人",
  "申请人",
  "被申请人",
]);

export const STAGE_ORDER = [
  "庭前准备",
  "宣读权利",
  "法庭调查",
  "举证质证",
  "法庭辩论",
  "最后陈述",
  "评析宣判",
];

export const STAGE_INDEX = new Map(STAGE_ORDER.map((name, i) => [name, i]));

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

export function argsOf(line) {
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

// 日期校验：仅接受合法的 YYYY-MM-DD。
export function isValidDate(value) {
  const v = (value ?? "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const [y, mo, d] = v.split("-").map(Number);
  const dt = new Date(y, mo - 1, d);
  return (
    dt.getFullYear() === y && dt.getMonth() === mo - 1 && dt.getDate() === d
  );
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

// ---------- 隐私与敏感信息检查 ----------

const PRIVACY_PATTERNS = [
  { name: "完整身份证号", re: /\b\d{17}[\dXx]\b/u },
  { name: "完整银行卡号", re: /\b\d{16,19}\b/u },
  { name: "完整手机号", re: /(?<!\d)1[3-9]\d{9}(?!\d)/u },
];

export function scanPrivacy(fileName, text) {
  const errors = [];
  const lines = (text ?? "").split(/\r?\n/);
  lines.forEach((line, i) => {
    const idMatch = PRIVACY_PATTERNS[0].re.exec(line);
    if (idMatch) {
      errors.push(
        `${fileName} 第 ${i + 1} 行出现完整身份证号，请改为「某」或打码（如 138****5678）；命中片段：${idMatch[0].slice(0, 4)}…`,
      );
      return;
    }
    for (const { name, re } of PRIVACY_PATTERNS.slice(1)) {
      const match = re.exec(line);
      if (match) {
        errors.push(
          `${fileName} 第 ${i + 1} 行出现${name}，请改为「某」或打码（如 138****5678）；命中片段：${match[0].slice(0, 4)}…`,
        );
      }
    }
  });
  return errors;
}

// ---------- court.md 解析 ----------

const FREE_TEXT_SECTIONS = new Set(["limits", "note"]);

export function parseCourt(text) {
  const out = {
    case: "",
    court: "",
    procedure: "",
    date: "",
    mode: "",
    role: "旁听学生",
    parties: [],
    issues: [],
    stages: [],
    observes: [],
    questions: [],
    takeaways: [],
    limits: "",
    note: "",
  };
  let freeSection = null;

  const appendFree = (sec, line) => {
    out[sec] = out[sec] ? `${out[sec]}\n${line}` : line;
  };

  for (const raw of (text ?? "").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const cmdMatch = /^\\([a-z]+)/.exec(line);
    if (!cmdMatch) {
      if (freeSection) appendFree(freeSection, line);
      continue;
    }
    const cmd = cmdMatch[1];
    if (FREE_TEXT_SECTIONS.has(cmd)) {
      freeSection = cmd;
      const freeArgs = argsOf(line);
      if (freeArgs[0]) out[cmd] = freeArgs[0];
      continue;
    }
    freeSection = null;
    const args = argsOf(line);
    switch (cmd) {
      case "case":
        out.case = args[0] ?? "";
        break;
      case "court":
        out.court = args[0] ?? "";
        break;
      case "procedure":
        out.procedure = args[0] ?? "";
        break;
      case "date":
        out.date = args[0] ?? "";
        break;
      case "mode":
        out.mode = args[0] ?? "";
        break;
      case "role":
        out.role = args[0] || "旁听学生";
        break;
      case "party": {
        const [id, position, name, claim] = args;
        out.parties.push({ id: id ?? "", position: position ?? "", name: name ?? "", claim: claim ?? "" });
        break;
      }
      case "issue": {
        const [id, issueText] = args;
        out.issues.push({ id: id ?? "", text: issueText ?? "" });
        break;
      }
      case "stage": {
        const [id, stageName, observation] = args;
        out.stages.push({ id: id ?? "", stage: stageName ?? "", observation: observation ?? "", refs: refsOf(line) });
        break;
      }
      case "observe": {
        const [id, issueId, observation, evaluation] = args;
        out.observes.push({
          id: id ?? "",
          issueId: issueId ?? "",
          observation: observation ?? "",
          evaluation: evaluation ?? "",
          refs: refsOf(line),
        });
        break;
      }
      case "question": {
        const [id, question, direction] = args;
        out.questions.push({ id: id ?? "", question: question ?? "", direction: direction ?? "" });
        break;
      }
      case "takeaway": {
        const [id, text] = args;
        out.takeaways.push({ id: id ?? "", text: text ?? "" });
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

// ---------- 字数统计 ----------

// 剔除空白与 [S#@…] 标记后计字符数（汉字、字母、数字等）。
export function observableCharCount(parsed) {
  const chunks = [
    ...parsed.stages.map((s) => s.observation),
    ...parsed.observes.flatMap((o) => [o.observation, o.evaluation]),
    ...parsed.takeaways.map((t) => t.text),
  ];
  const text = chunks.join("\n").replace(/\[S\d+@[^\]]*\]/gu, "");
  return text.replace(/\s/gu, "").length;
}

// ---------- 校验 ----------

export function validate(parsed, ledger) {
  const errors = [];
  const warnings = [];
  const { sources } = ledger;

  if (parsed.unknown) errors.push(...parsed.unknown);

  if (!parsed.case) errors.push("缺少 \\case{} 案件名称");
  if (!parsed.court) errors.push("缺少 \\court{} 法院");
  if (!PROCEDURES.has(parsed.procedure)) {
    errors.push(`\\procedure{} 必须为：${[...PROCEDURES].join("|")}，当前为：${parsed.procedure || "（空）"}`);
  }
  if (!isValidDate(parsed.date)) {
    errors.push(`\\date{} 必须为合法 YYYY-MM-DD，当前为：${parsed.date || "（空）"}`);
  }
  if (!MODES.has(parsed.mode)) {
    errors.push(`\\mode{} 必须为 线下 或 线上，当前为：${parsed.mode || "（空）"}`);
  }

  // 诉讼参与方
  if (parsed.parties.length < 2) errors.push(`\\party{} 至少 2 个，当前 ${parsed.parties.length} 个`);
  for (const party of parsed.parties) {
    if (!party.id || !party.position || !party.name || !party.claim) {
      errors.push(`${party.id || "（编号空）"} \\party{} 的诉讼地位、名称、主要主张均不能为空`);
    }
    if (!PARTY_POSITIONS.has(party.position)) {
      errors.push(`${party.id} 诉讼地位非法：${party.position || "（空）"}；可选：${[...PARTY_POSITIONS].join("|")}`);
    }
  }

  // 争点
  if (parsed.issues.length === 0) errors.push("至少需要一条 \\issue{} 争点");
  const issueCheck = continuousIds(parsed.issues.map((i) => i.id), "I");
  if (!issueCheck.ok) errors.push(`争点编号：${issueCheck.reason}`);
  for (const issue of parsed.issues) {
    if (!issue.text) errors.push(`争点 ${issue.id} 表述为空`);
  }
  const issueIds = new Set(parsed.issues.map((i) => i.id));

  // 庭审阶段
  if (parsed.stages.length < 5) errors.push(`\\stage{} 至少 5 个阶段，当前 ${parsed.stages.length} 个`);
  const stageCheck = continuousIds(parsed.stages.map((s) => s.id), "T");
  if (!stageCheck.ok) errors.push(`阶段编号：${stageCheck.reason}`);
  let prevIndex = -1;
  const seenStage = new Set();
  for (const stage of parsed.stages) {
    const idx = STAGE_INDEX.get(stage.stage);
    if (idx === undefined) {
      errors.push(`${stage.id} 阶段名称非法：${stage.stage || "（空）"}；可选：${STAGE_ORDER.join("|")}`);
      continue;
    }
    if (seenStage.has(stage.stage)) errors.push(`${stage.id} 阶段重复出现：${stage.stage}`);
    seenStage.add(stage.stage);
    if (idx < prevIndex) errors.push(`阶段顺序回退：${stage.stage} 出现在前一阶段之后`);
    prevIndex = idx;
    if (!stage.observation) errors.push(`${stage.id}（${stage.stage}）观察记录为空`);
  }

  // 观察记录
  if (parsed.observes.length < 3) errors.push(`\\observe{} 至少 3 条，当前 ${parsed.observes.length} 条`);
  const observeCheck = continuousIds(parsed.observes.map((o) => o.id), "O");
  if (!observeCheck.ok) errors.push(`观察编号：${observeCheck.reason}`);
  const coveredIssues = new Set();
  for (const observe of parsed.observes) {
    if (!issueIds.has(observe.issueId)) {
      errors.push(`${observe.id} 关联的争点 ${observe.issueId || "（空）"} 不存在`);
    } else {
      coveredIssues.add(observe.issueId);
    }
    if (!observe.observation) errors.push(`${observe.id} 程序或实体观察为空`);
    if (!observe.evaluation) {
      errors.push(`${observe.id} 评价或依据为空`);
    } else if (!/\[S\d+@[^\]]*\]/u.test(observe.evaluation) && !observe.evaluation.includes("待核验")) {
      errors.push(`${observe.id} 评价/依据须含 [S#@定位] 或「待核验」`);
    }
  }
  for (const issue of parsed.issues) {
    if (!coveredIssues.has(issue.id)) errors.push(`争点 ${issue.id} 未被任何 \\observe{} 关联`);
  }

  // 疑问
  if (parsed.questions.length < 2) errors.push(`\\question{} 至少 2 条，当前 ${parsed.questions.length} 条`);
  const questionCheck = continuousIds(parsed.questions.map((q) => q.id), "Q");
  if (!questionCheck.ok) errors.push(`疑问编号：${questionCheck.reason}`);
  for (const question of parsed.questions) {
    if (!question.question || !question.direction) {
      errors.push(`${question.id} 疑问与庭后查证方向均不能为空`);
    }
  }

  // 收获
  if (parsed.takeaways.length < 1) errors.push("\\takeaway{} 至少 1 条");
  const takeawayCheck = continuousIds(parsed.takeaways.map((t) => t.id), "K");
  if (!takeawayCheck.ok) errors.push(`收获编号：${takeawayCheck.reason}`);
  for (const takeaway of parsed.takeaways) {
    if (!takeaway.text) errors.push(`${takeaway.id} 收获或学习点为空`);
  }

  // 局限
  if (!parsed.limits.trim()) errors.push("\\limits{} 局限说明不能为空");

  // 来源引用校验
  const referenced = new Set();
  const collectRefs = (text) => {
    for (const ref of refsOf(text)) referenced.add(ref.id);
  };
  for (const stage of parsed.stages) for (const ref of stage.refs) referenced.add(ref.id);
  for (const observe of parsed.observes) {
    collectRefs(observe.evaluation);
    for (const ref of observe.refs) referenced.add(ref.id);
  }
  for (const id of referenced) {
    const source = sources.get(id);
    if (!source) {
      errors.push(`正文引用的来源 ${id} 不在 sources.md 台账中`);
    } else if (source.status === "not_found") {
      errors.push(`来源 ${id} 状态为 not_found，不得在正文中作为依据使用`);
    } else {
      if (!source.locator) errors.push(`来源 ${id} 的定位（locator）为空`);
      if (source.status === "unverified") warnings.push(`来源 ${id}（${source.title}）尚未核验，引用内容待查原文`);
    }
  }

  // 正文字数
  const count = observableCharCount(parsed);
  if (count < 400) errors.push(`正文观察合计不少于 400 字，当前 ${count} 字`);

  return { errors, warnings, wordCount: count };
}

// ---------- 交付物渲染 ----------

function sourceLine(source) {
  const loc = source.locator ? `｜定位：${source.locator}` : "";
  return `- ${source.id}｜${source.kind}｜${source.title}${loc}｜核验状态：${source.status}`;
}

export function render(parsed, ledger, meta) {
  const { sources } = ledger;
  const sourceList = [...sources.values()];
  const unverified = sourceList.filter((s) => s.status === "unverified");
  const notFound = sourceList.filter((s) => s.status === "not_found");

  const md = [];
  md.push(`# ${parsed.case}`);
  md.push("");
  md.push("## 一、基本信息");
  md.push("");
  md.push(`- 案件名称：${parsed.case}`);
  md.push(`- 审理法院：${parsed.court}`);
  md.push(`- 程序类型：${parsed.procedure}`);
  md.push(`- 开庭日期：${parsed.date}`);
  md.push(`- 旁听方式：${parsed.mode}`);
  md.push(`- 旁听角色：${parsed.role}`);
  md.push("");

  md.push("## 二、庭审流程时间轴");
  md.push("");
  md.push("| 编号 | 阶段 | 观察记录 |");
  md.push("|---|---|---|");
  for (const stage of parsed.stages) {
    md.push(`| ${stage.id} | ${stage.stage} | ${stage.observation} |`);
  }
  md.push("");

  md.push("## 三、诉讼参与方与主张");
  md.push("");
  md.push("| 编号 | 诉讼地位 | 名称或化名 | 主要主张 |");
  md.push("|---|---|---|---|");
  for (const party of parsed.parties) {
    md.push(`| ${party.id} | ${party.position} | ${party.name} | ${party.claim} |`);
  }
  md.push("");

  md.push("## 四、争议焦点");
  md.push("");
  for (const issue of parsed.issues) {
    md.push(`- ${issue.id}：${issue.text}`);
  }
  md.push("");

  md.push("## 五、程序与实体观察");
  md.push("");
  md.push("| 编号 | 关联争点 | 程序或实体观察 | 评价或依据 |");
  md.push("|---|---|---|---|");
  for (const observe of parsed.observes) {
    md.push(`| ${observe.id} | ${observe.issueId} | ${observe.observation} | ${observe.evaluation} |`);
  }
  md.push("");

  md.push("## 六、疑问与查证");
  md.push("");
  md.push("| 编号 | 疑问 | 庭后查证方向 |");
  md.push("|---|---|---|");
  for (const question of parsed.questions) {
    md.push(`| ${question.id} | ${question.question} | ${question.direction} |`);
  }
  md.push("");

  md.push("## 七、收获");
  md.push("");
  for (const takeaway of parsed.takeaways) {
    md.push(`- ${takeaway.id}：${takeaway.text}`);
  }
  md.push("");

  md.push("## 八、局限与声明");
  md.push("");
  md.push(parsed.limits);
  md.push("");
  md.push("本技能是学习辅助，不构成法律意见；法条、案号、文献以官方文本为准。");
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
    case: parsed.case,
    court: parsed.court,
    procedure: parsed.procedure,
    date: parsed.date,
    mode: parsed.mode,
    role: parsed.role,
    parties: parsed.parties,
    issues: parsed.issues,
    stages: parsed.stages,
    observes: parsed.observes,
    questions: parsed.questions,
    takeaways: parsed.takeaways,
    limits: parsed.limits,
    note: parsed.note,
    sources: sourceList.map((s) => ({ id: s.id, kind: s.kind, title: s.title, status: s.status })),
    unverified: unverified.map((s) => s.id),
    not_found: notFound.map((s) => s.id),
    wordCount: meta.wordCount,
  };

  return { md: md.join("\n"), json };
}
