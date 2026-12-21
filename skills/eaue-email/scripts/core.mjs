// eaue-email 法律邮件与消息起草：解析、硬门槛校验与交付物渲染。
// 只用 node: 内置模块；不联网；不依赖当前工作目录；不生成时间戳。

const IDENTITIES = new Set([
  "导师",
  "带教律师",
  "合伙人",
  "同事",
  "当事人",
  "对方律师",
  "法院书记员",
  "其他",
]);
const TONES = new Set(["正式", "简明", "委婉坚定"]);
const LANGS = new Set(["zh", "en", "bilingual"]);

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
const PLACEHOLDER_RE = /【|】|TODO|XXX|xxx|\[稱呼\]|\[称呼\]|\[收件人\]|\[姓名\]|\[律师\]/i;

// 隐私与敏感号码规则：银行卡号、身份证号、手机号。
// 检测时给出文件与行号；打码形式（含星号或间隔）不命中。
// 银行卡号全为数字，先判；身份证号末位可为 X，X 不会命中全数字规则。
const PRIVACY_RULES = [
  { kind: "银行卡号", re: /(?<!\d)\d{16,19}(?!\d|X)/u },
  { kind: "身份证号", re: /(?<!\d)\d{17}[\dXx](?!\d)/ },
  { kind: "手机号", re: /(?<!\d)1[3-9]\d{9}(?!\d)/ },
];

const SECTION_HEADERS = new Set(["facts", "asks"]);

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

// 校验 YYYY-MM-DD 为真实日历日期；非法返回 null。
export function normalizeDate(value) {
  const v = (value ?? "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const [y, mo, d] = v.split("-").map(Number);
  if (mo < 1 || mo > 12) return null;
  const daysInMonth = [31, (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 29 : 28, 31, 30, 31, 30, 31, 30, 31, 30, 31, 30];
  if (d < 1 || d > daysInMonth[mo - 1]) return null;
  return v;
}

// 中文字数：不计空白字符。
export function countChinese(text) {
  return (text ?? "").replace(/\s+/g, "").length;
}

// 英文词数：按空白分词计数。
export function countWords(text) {
  return (text ?? "").split(/\s+/u).filter(Boolean).length;
}

export function hasPlaceholder(text) {
  PLACEHOLDER_RE.lastIndex = 0;
  return PLACEHOLDER_RE.test(text ?? "");
}

// 逐行扫描隐私号码，返回 [{ file, line, kind, snippet }]。
export function scanPrivacy(fileName, text) {
  const hits = [];
  const lines = (text ?? "").split(/\r?\n/);
  lines.forEach((line, i) => {
    for (const rule of PRIVACY_RULES) {
      rule.re.lastIndex = 0;
      if (rule.re.test(line)) {
        hits.push({ file: fileName, line: i + 1, kind: rule.kind, snippet: line.trim() });
        break;
      }
    }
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

// 把跨行未闭合的花括号命令合并为一条命令（如多行结语）。
function balancedCommands(text) {
  const lines = (text ?? "").split(/\r?\n/);
  const out = [];
  let buf = "";
  for (const line of lines) {
    const candidate = buf ? `${buf}\n${line}` : line;
    const opens = (candidate.match(/\{/g) || []).length;
    const closes = (candidate.match(/\}/g) || []).length;
    if (opens > closes) {
      buf = candidate;
      continue;
    }
    out.push(candidate);
    buf = "";
  }
  if (buf) out.push(buf);
  return out;
}

// ---------- email.md 解析 ----------

export function parseEmail(text) {
  const out = {
    identity: "",
    salutation: "",
    cc: "",
    lang: "zh",
    tone: "正式",
    topic: "",
    purpose: "",
    facts: [],
    asks: [],
    attaches: [],
    closing: "",
    senderName: "",
    senderRole: "",
    date: "",
    sms: "",
    note: "",
    en: "",
    entopic: "",
    unknown: [],
  };

  for (const raw of balancedCommands(text)) {
    const line = raw.trim();
    if (!line) continue;
    const cmdMatch = /^\\([a-z]+)/u.exec(line);
    if (!cmdMatch) continue;
    const cmd = cmdMatch[1];
    if (SECTION_HEADERS.has(cmd)) continue;

    const args = argsOf(line);
    switch (cmd) {
      case "to":
        out.identity = args[0] ?? "";
        out.salutation = args[1] ?? "";
        break;
      case "cc":
        out.cc = args[0] ?? "";
        break;
      case "lang":
        out.lang = args[0] ?? "";
        break;
      case "tone":
        out.tone = args[0] ?? "";
        break;
      case "topic":
        out.topic = args[0] ?? "";
        break;
      case "purpose":
        out.purpose = args[0] ?? "";
        break;
      case "fact":
        out.facts.push({ id: args[0] ?? "", text: args[1] ?? "", refs: refsOf(line) });
        break;
      case "ask":
        out.asks.push({ id: args[0] ?? "", text: args[1] ?? "", deadline: args[2] ?? "", refs: refsOf(line) });
        break;
      case "attach":
        out.attaches.push({ id: args[0] ?? "", name: args[1] ?? "" });
        break;
      case "closing":
        out.closing = args[0] ?? "";
        break;
      case "sender":
        out.senderName = args[0] ?? "";
        out.senderRole = args[1] ?? "";
        break;
      case "date":
        out.date = args[0] ?? "";
        break;
      case "sms":
        out.sms = args[0] ?? "";
        break;
      case "note":
        out.note = args[0] ?? "";
        break;
      case "en":
        out.en = args[0] ?? "";
        break;
      case "entopic":
        out.entopic = args[0] ?? "";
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

  if (!IDENTITIES.has(parsed.identity)) {
    errors.push(`\\to{} 身份必须为：${[...IDENTITIES].join(" / ")}，当前为：${parsed.identity || "（空）"}`);
  }
  if (!parsed.salutation) errors.push("\\to{身份}{称呼} 称呼不能为空");
  if (!TONES.has(parsed.tone)) {
    errors.push(`\\tone{} 必须为：${[...TONES].join(" / ")}，当前为：${parsed.tone || "（空）"}`);
  }
  if (!LANGS.has(parsed.lang)) {
    errors.push(`\\lang{} 必须为：${[...LANGS].join(" / ")}，当前为：${parsed.lang || "（空）"}`);
  }

  if (!parsed.topic) errors.push("缺少 \\topic{} 邮件主题");
  if (!parsed.purpose) errors.push("缺少 \\purpose{} 一句话目的");
  if (!parsed.closing) errors.push("缺少 \\closing{} 结语");
  if (!parsed.senderName) errors.push("缺少 \\sender{} 署名姓名");
  if (!parsed.senderRole) errors.push("\\sender{姓名}{身份} 身份不能为空");
  if (normalizeDate(parsed.date) === null) {
    errors.push(`\\date{} 日期应为合法 YYYY-MM-DD：${parsed.date || "（空）"}`);
  }

  if (parsed.facts.length === 0) errors.push("\\facts{} 下至少需要一条 \\fact{}");
  const factCheck = continuousIds(parsed.facts.map((f) => f.id), "F");
  if (!factCheck.ok) errors.push(`事实编号：${factCheck.reason}`);
  for (const fact of parsed.facts) {
    if (!fact.text) errors.push(`${fact.id} 事实内容为空`);
  }

  if (parsed.asks.length === 0) errors.push("\\asks{} 下至少需要一条 \\ask{}");
  const askCheck = continuousIds(parsed.asks.map((a) => a.id), "A");
  if (!askCheck.ok) errors.push(`请求编号：${askCheck.reason}`);
  for (const ask of parsed.asks) {
    if (!ask.text) errors.push(`${ask.id} 请求内容为空`);
    if (ask.deadline === "") errors.push(`${ask.id} 期限字段不能为空（无期限写「无」）`);
  }

  const factIds = new Set(parsed.facts.map((f) => f.id));
  for (const fact of parsed.facts) {
    const re = /F(\d+)/g;
    let m;
    while ((m = re.exec(fact.text)) !== null) {
      const fid = `F${m[1]}`;
      if (!factIds.has(fid)) errors.push(`${fact.id} 引用的事实编号 ${fid} 不存在`);
    }
  }

  const needsEnglish = parsed.lang === "en" || parsed.lang === "bilingual";
  if (needsEnglish && !parsed.en) {
    errors.push(`\\lang{${parsed.lang}} 时必须提供 \\en{} 英文正文`);
  }

  // 篇幅上限：中文正文（事实 + 请求 + 结语）。
  const zhBody = [...parsed.facts.map((f) => f.text), ...parsed.asks.map((a) => a.text), parsed.closing].join("\n");
  if (countChinese(zhBody) > 600) {
    errors.push(`中文正文超过 600 字（当前 ${countChinese(zhBody)} 字）`);
  }
  if (parsed.en && countWords(parsed.en) > 350) {
    errors.push(`英文正文超过 350 词（当前 ${countWords(parsed.en)} 词）`);
  }
  if (parsed.sms && countChinese(parsed.sms) > 160) {
    errors.push(`精简消息版超过 160 字（当前 ${countChinese(parsed.sms)} 字）`);
  }

  // 占位符检测（整篇工作件）。
  const whole = [
    parsed.identity,
    parsed.salutation,
    parsed.cc,
    parsed.topic,
    parsed.purpose,
    parsed.closing,
    parsed.senderName,
    parsed.senderRole,
    parsed.note,
    parsed.sms,
    parsed.en,
    parsed.entopic,
    ...parsed.facts.map((f) => f.text),
    ...parsed.asks.map((a) => `${a.text} ${a.deadline}`),
    ...parsed.attaches.map((a) => a.name),
  ].join("\n");
  if (hasPlaceholder(whole)) {
    errors.push("正文残留未填占位（【 】、TODO、XXX、[稱呼] 等）；匿名化请写成「某」字");
  }

  // 来源引用校验。
  const referenced = new Set();
  const collectRefs = (text) => {
    for (const ref of refsOf(text)) referenced.add(ref.id);
  };
  collectRefs(parsed.topic);
  collectRefs(parsed.purpose);
  collectRefs(parsed.closing);
  collectRefs(parsed.note);
  collectRefs(parsed.en);
  for (const fact of parsed.facts) for (const ref of fact.refs) referenced.add(ref.id);
  for (const ask of parsed.asks) for (const ref of ask.refs) referenced.add(ref.id);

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
  md.push("# 法律邮件稿");
  md.push("");
  md.push("> 本件为学习练习用途，收件人、当事人与案号均已匿名化，不对应任何真实在审案件。");
  if (parsed.note) md.push(`> 发送前提醒：${parsed.note}`);
  md.push("");

  md.push("## 收件信息");
  md.push("");
  md.push(`- 收件人：${parsed.salutation}（${parsed.identity}）`);
  md.push(`- 抄送：${parsed.cc || "无"}`);
  md.push(`- 主题：${parsed.topic}`);
  md.push("");

  md.push("## 正文");
  md.push("");
  md.push(parsed.purpose);
  md.push("");

  md.push("### 事实");
  md.push("");
  for (const fact of parsed.facts) md.push(`- ${fact.id}：${fact.text}`);
  md.push("");

  md.push("### 请求");
  md.push("");
  for (const ask of parsed.asks) md.push(`- ${ask.id}：${ask.text}（期限：${ask.deadline}）`);
  md.push("");

  if (parsed.closing) {
    for (const line of parsed.closing.split(/\r?\n/)) md.push(line);
    md.push("");
  }

  const needsEnglish = parsed.lang === "en" || parsed.lang === "bilingual";
  if (needsEnglish && parsed.en) {
    md.push("## 英文版本");
    md.push("");
    const enLines = parsed.en.split(/\r?\n/);
    const enTopic = parsed.entopic || enLines[0] || "";
    const enBody = parsed.entopic ? parsed.en : enLines.slice(1).join("\n");
    md.push(`**Subject:** ${enTopic}`);
    md.push("");
    md.push(enBody);
    md.push("");
  }

  md.push("## 附件");
  md.push("");
  if (parsed.attaches.length === 0) {
    md.push("（无）");
  } else {
    for (const attach of parsed.attaches) md.push(`- ${attach.id}：${attach.name}`);
  }
  md.push("");

  md.push("## 落款");
  md.push("");
  md.push(`${parsed.senderName}（${parsed.senderRole}）`);
  md.push(`日期：${parsed.date}`);
  md.push("");

  if (parsed.sms) {
    md.push("## 精简消息版（微信/短信）");
    md.push("");
    md.push(parsed.sms);
    md.push("");
  }

  md.push("## 发送前检查清单");
  md.push("");
  md.push("- [ ] 收件人身份与称呼已核对");
  md.push("- [ ] 主题准确概括邮件目的");
  md.push("- [ ] 事实均有材料支撑，未核验事项已标注");
  md.push("- [ ] 附件已附上，名称与正文一致");
  md.push("- [ ] 各项请求期限明确，无未填占位");
  md.push("- [ ] 未披露完整身份证号、银行卡号、手机号等敏感信息");
  md.push("- [ ] 结尾敬语与落款完整");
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
    identity: parsed.identity,
    salutation: parsed.salutation,
    cc: parsed.cc,
    lang: parsed.lang,
    tone: parsed.tone,
    topic: parsed.topic,
    purpose: parsed.purpose,
    facts: parsed.facts,
    asks: parsed.asks,
    attaches: parsed.attaches,
    closing: parsed.closing,
    sender: { name: parsed.senderName, role: parsed.senderRole },
    date: parsed.date,
    sms: parsed.sms,
    note: parsed.note,
    en: parsed.en,
    entopic: parsed.entopic,
    sources: sourceList.map((s) => ({ id: s.id, kind: s.kind, title: s.title, status: s.status })),
    unverified: unverified.map((s) => s.id),
    not_found: notFound.map((s) => s.id),
  };

  return { md: md.join("\n"), json };
}
